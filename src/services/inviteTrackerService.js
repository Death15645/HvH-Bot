// Invite tracker: counts who joined through whose invite, logs joins and leaves,
// and lets admins adjust extra (bonus) invites.
import { logger } from '../utils/logger.js';

const trackerKey = guildId => `guild:${guildId}:invitetracker`;
const snapshots = new Map(); // guildId -> { invites: Map<code, uses>, vanityUses }
const queues = new Map();    // guildId -> promise chain

export function emptyInviteData() {
  return { channelId: null, inviters: {}, members: {}, inviteUses: {}, vanityUses: 0 };
}

function normalizeData(raw) {
  const base = raw && typeof raw === 'object' ? raw : {};
  const inviters = {};
  for (const [id, rec] of Object.entries(base.inviters || {})) {
    if (!rec || typeof rec !== 'object') continue;
    inviters[String(id)] = {
      joins: Math.max(0, Math.trunc(Number(rec.joins) || 0)),
      leaves: Math.max(0, Math.trunc(Number(rec.leaves) || 0)),
      bonus: Math.trunc(Number(rec.bonus) || 0),
      username: typeof rec.username === 'string' ? rec.username : '',
    };
  }
  const members = {};
  for (const [id, rec] of Object.entries(base.members || {})) {
    if (!rec || typeof rec !== 'object') continue;
    members[String(id)] = {
      inviterId: rec.inviterId ? String(rec.inviterId) : null,
      inviterName: rec.inviterName ? String(rec.inviterName) : null,
      joinedAt: Number(rec.joinedAt) || 0,
    };
  }
  const inviteUses = {};
  for (const [code, uses] of Object.entries(base.inviteUses || {})) {
    inviteUses[code] = Math.max(0, Math.trunc(Number(uses) || 0));
  }
  return {
    channelId: typeof base.channelId === 'string' ? base.channelId : null,
    inviters,
    members,
    inviteUses,
    vanityUses: Math.max(0, Math.trunc(Number(base.vanityUses) || 0)),
  };
}

async function readData(client, guildId) {
  try {
    if (!client?.db || typeof client.db.get !== 'function') return emptyInviteData();
    const raw = await client.db.get(trackerKey(guildId), null);
    return normalizeData(raw);
  } catch (error) {
    logger.error('Could not read invite tracker data: ' + error.message);
    return emptyInviteData();
  }
}

async function writeData(client, guildId, data) {
  if (!client?.db || typeof client.db.set !== 'function') return false;
  const saved = await client.db.set(trackerKey(guildId), data);
  return saved !== false;
}

function enqueue(guildId, task) {
  const previous = queues.get(guildId) || Promise.resolve();
  const current = previous.then(task, task);
  const settled = current.then(() => {}, () => {});
  queues.set(guildId, settled);
  settled.then(() => { if (queues.get(guildId) === settled) queues.delete(guildId); });
  return current;
}

export function getInviteStats(data, userId) {
  const rec = data.inviters[String(userId)] || { joins: 0, leaves: 0, bonus: 0 };
  const total = Math.max(0, rec.joins - rec.leaves + rec.bonus);
  return { joins: rec.joins, leaves: rec.leaves, bonus: rec.bonus, total };
}

export async function getInviteStatsForUser(client, guildId, userId) {
  const data = await readData(client, guildId);
  return getInviteStats(data, userId);
}

export async function setInviteLogChannel(client, guildId, channelId) {
  return enqueue(guildId, async () => {
    const data = await readData(client, guildId);
    data.channelId = channelId || null;
    await writeData(client, guildId, data);
    return data;
  });
}

// Adds invites when delta is positive, removes them when delta is negative (never below 0 total).
export async function adjustInvites(client, guildId, userId, delta, username = null) {
  const id = String(userId);
  return enqueue(guildId, async () => {
    const data = await readData(client, guildId);
    const rec = data.inviters[id] || { joins: 0, leaves: 0, bonus: 0, username: '' };
    if (username) rec.username = String(username);
    const before = getInviteStats(data, id).total;
    let removed = 0;
    const amount = Math.trunc(Number(delta) || 0);
    if (amount > 0) rec.bonus += amount;
    else if (amount < 0) {
      removed = Math.min(before, Math.abs(amount));
      rec.bonus -= removed;
    }
    data.inviters[id] = rec;
    await writeData(client, guildId, data);
    return { before, removed, ...getInviteStats(data, id) };
  });
}

// On bot start: remember current invite uses so the next join can be detected correctly.
export async function primeInviteSnapshots(client) {
  for (const guild of client.guilds.cache.values()) {
    try {
      const invites = await guild.invites.fetch();
      const map = new Map();
      for (const invite of invites.values()) map.set(invite.code, invite.uses ?? 0);
      let vanityUses = 0;
      if (guild.vanityURLCode) {
        const vanity = await guild.fetchVanityData().catch(() => null);
        if (typeof vanity?.uses === 'number') vanityUses = vanity.uses;
      }
      snapshots.set(guild.id, { invites: map, vanityUses });
    } catch (error) {
      logger.debug(`Invite snapshot skipped for guild ${guild.id}: ${error.message}`);
    }
  }
}

function snapshotFor(guildId, data) {
  const existing = snapshots.get(guildId);
  if (existing) return existing;
  const invites = new Map();
  for (const [code, uses] of Object.entries(data.inviteUses || {})) invites.set(code, Number(uses) || 0);
  const created = { invites, vanityUses: data.vanityUses || 0 };
  snapshots.set(guildId, created);
  return created;
}

async function detectInviter(guild, data) {
  const hadSnapshot = snapshots.has(guild.id) || Object.keys(data.inviteUses || {}).length > 0;
  const snapshot = snapshotFor(guild.id, data);
  let fetched = null;
  try {
    fetched = await guild.invites.fetch();
  } catch (error) {
    logger.debug(`Could not fetch invites for guild ${guild.id}: ${error.message}`);
  }

  let best = null;
  if (fetched) {
    if (hadSnapshot) {
      for (const invite of fetched.values()) {
        const before = snapshot.invites.has(invite.code)
          ? snapshot.invites.get(invite.code)
          : (data.inviteUses?.[invite.code] ?? 0);
        const after = invite.uses ?? 0;
        const delta = after - before;
        if (delta <= 0) continue;
        if (!best || delta > best.delta ||
            (delta === best.delta && (invite.createdTimestamp || 0) > (best.invite.createdTimestamp || 0))) {
          best = { invite, delta };
        }
      }
    }

    const next = new Map();
    for (const invite of fetched.values()) next.set(invite.code, invite.uses ?? 0);
    snapshot.invites = next;
    data.inviteUses = Object.fromEntries(next);
  }

  let vanityUsed = false;
  if (guild.vanityURLCode) {
    const vanity = await guild.fetchVanityData().catch(() => null);
    if (typeof vanity?.uses === 'number') {
      if (hadSnapshot && !best && vanity.uses > snapshot.vanityUses) vanityUsed = true;
      snapshot.vanityUses = vanity.uses;
      data.vanityUses = vanity.uses;
    }
  }

  if (best) {
    const inviter = best.invite.inviter;
    return {
      inviterId: inviter?.id || best.invite.inviterId || null,
      inviterName: inviter?.username || null,
      vanity: false,
    };
  }
  return vanityUsed ? { inviterId: null, inviterName: null, vanity: true } : null;
}

async function getLogChannel(client, guild, channelId) {
  if (!channelId) return null;
  const channel = guild.channels.cache.get(channelId)
    || await guild.channels.fetch(channelId).catch(() => null)
    || await client.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased?.()) return null;
  return channel;
}

async function sendLog(client, guild, channelId, content, mentionId) {
  const channel = await getLogChannel(client, guild, channelId);
  if (!channel) return;
  try {
    await channel.send({
      content,
      allowedMentions: { parse: [], users: mentionId ? [String(mentionId)] : [], repliedUser: false },
    });
  } catch (error) {
    logger.warn('Invite tracker log could not be sent: ' + error.message);
  }
}

export async function handleInviteJoin(member) {
  const guild = member?.guild;
  const user = member?.user;
  if (!guild || !user || user.bot) return;
  const client = member.client || guild.client;
  try {
    await enqueue(guild.id, async () => {
      const data = await readData(client, guild.id);
      const detected = await detectInviter(guild, data);
      const inviterId = detected?.inviterId || null;
      let inviterName = detected?.inviterName || null;

      if (inviterId) {
        if (!inviterName) {
          inviterName = (await client.users.fetch(inviterId).catch(() => null))?.username
            || data.inviters[inviterId]?.username
            || 'Unknown';
        }
        const rec = data.inviters[inviterId] || { joins: 0, leaves: 0, bonus: 0, username: inviterName };
        rec.joins += 1;
        rec.username = inviterName;
        data.inviters[inviterId] = rec;
        data.members[user.id] = { inviterId, inviterName, joinedAt: Date.now() };
      } else {
        data.members[user.id] = { inviterId: null, inviterName: null, joinedAt: Date.now() };
      }

      await writeData(client, guild.id, data);

      const userLabel = `<@${user.id}> (${user.username})`;
      if (inviterId) {
        const total = getInviteStats(data, inviterId).total;
        await sendLog(client, guild, data.channelId,
          `${userLabel} joined the server, they were invited by ${inviterName}. They now have ${total} invite${total === 1 ? '' : 's'}.`,
          user.id);
      } else if (detected?.vanity) {
        await sendLog(client, guild, data.channelId,
          `${userLabel} joined the server with the vanity invite.`, user.id);
      } else {
        await sendLog(client, guild, data.channelId,
          `${userLabel} joined the server. I could not find who invited them.`, user.id);
      }
    });
  } catch (error) {
    logger.error('Invite tracker join error: ' + error.message);
  }
}

export async function handleInviteLeave(member) {
  const guild = member?.guild;
  const user = member?.user;
  if (!guild || !user || user.bot) return;
  const client = member.client || guild.client;
  try {
    await enqueue(guild.id, async () => {
      const data = await readData(client, guild.id);
      const record = data.members[user.id];
      let inviterName = null;

      if (record) {
        delete data.members[user.id];
        if (record.inviterId) {
          const rec = data.inviters[record.inviterId];
          if (rec) {
            rec.leaves += 1;
            inviterName = rec.username || null;
          }
          if (!inviterName) {
            inviterName = record.inviterName
              || (await guild.members.fetch(record.inviterId).catch(() => null))?.user?.username
              || (await client.users.fetch(record.inviterId).catch(() => null))?.username
              || null;
            if (inviterName && rec) rec.username = inviterName;
          }
        }
        await writeData(client, guild.id, data);
      }

      const userLabel = `<@${user.id}> (${user.username})`;
      const content = inviterName
        ? `${userLabel} left the server, they were invited by ${inviterName}.`
        : `${userLabel} left the server.`;
      await sendLog(client, guild, data.channelId, content, user.id);
    });
  } catch (error) {
    logger.error('Invite tracker leave error: ' + error.message);
  }
}
