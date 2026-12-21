import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { logger } from '../utils/logger.js';

const VIEW = PermissionFlagsBits.ViewChannel;
const locks = new Map();
const autoCache = new Map();
const windows = new Map();
const triggered = new Set();
const stateKey = id => 'emergency_channel_visibility:' + id;
const autoKey = id => 'temp:autohide:' + id;

function exclusive(id, action) {
  const prior = locks.get(id) || Promise.resolve();
  const next = prior.catch(() => {}).then(action);
  locks.set(id, next);
  return next.finally(() => { if (locks.get(id) === next) locks.delete(id); });
}
function requireDb(client) {
  if (!client.db?.get || !client.db?.set || !client.db?.delete || client.db.isDegraded?.() || client.db.getStatus?.().isDegraded || (client.db.isAvailable && !client.db.isAvailable()))
    throw new Error('A persistent database is required to save and restore channel permissions.');
}
async function save(client, key, value) {
  if (!await client.db.set(key, value)) throw new Error('Could not save the channel privacy settings.');
}
function viewOf(overwrite) {
  if (overwrite?.allow.has(VIEW)) return true;
  if (overwrite?.deny.has(VIEW)) return false;
  return null;
}
function editable(channel) {
  return channel && !channel.isThread?.() && typeof channel.permissionOverwrites?.set === 'function';
}
async function channelsFor(guild) {
  return [...(await guild.channels.fetch()).values()].filter(editable);
}
function normalizeState(raw, guildId) {
  if (!raw) return null;
  if (raw.version === 2 && raw.active && Array.isArray(raw.channels)) return raw;
  if (Array.isArray(raw.channels)) {
    // Older snapshots changed @everyone and explicit View Channel allows.
    return { version: 2, active: true, guildId, channels: raw.channels.map(c => {
      const changes = [{ id: guildId, type: 0, view: c.everyoneView ?? null, existed: (c.overwrites || []).some(o => o.id === guildId) }];
      for (const o of c.overwrites || []) if (o.id !== guildId && o.view === true)
        changes.push({ id: o.id, type: o.type, view: o.view, existed: true });
      return { id: c.id, changes };
    }) };
  }
  return null;
}
function withView(allow, deny, value) {
  allow &= ~VIEW;
  deny &= ~VIEW;
  if (value === true) allow |= VIEW;
  if (value === false) deny |= VIEW;
  return { allow, deny };
}
function planHide(channel, guild, saved) {
  const current = new Map([...channel.permissionOverwrites.cache.values()].map(o => [
    o.id, { id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield, view: viewOf(o) }
  ]));
  const botId = guild.members.me?.id;
  if (!botId) throw new Error('The bot member is unavailable.');
  const desired = new Map([[guild.id, { type: 0, view: false }], [botId, { type: 1, view: true }]]);
  for (const o of current.values()) if (o.view === true && o.id !== botId && o.id !== guild.id)
    desired.set(o.id, { type: o.type, view: false });
  const changes = new Map((saved?.changes || []).map(o => [o.id, o]));
  let changed = false;
  for (const [id, target] of desired) {
    const old = current.get(id);
    if ((old?.view ?? null) === target.view) continue;
    if (!changes.has(id)) changes.set(id, { id, type: target.type, view: old?.view ?? null, existed: Boolean(old) });
    const bits = withView(old?.allow || 0n, old?.deny || 0n, target.view);
    current.set(id, { id, type: target.type, ...bits });
    changed = true;
  }
  return { saved: { id: channel.id, changes: [...changes.values()] }, changed,
    overwrites: [...current.values()].map(({ id, type, allow, deny }) => ({ id, type, allow, deny })) };
}
async function applyPlan(channel, plan, reason) {
  if (plan.changed) await channel.permissionOverwrites.set(plan.overwrites, reason);
}
async function hideUnlocked(guild, client, actor) {
  requireDb(client);
  const existing = normalizeState(await client.db.get(stateKey(guild.id)), guild.id);
  const state = existing || { version: 2, active: true, guildId: guild.id, createdAt: new Date().toISOString(), channels: [] };
  const channels = await channelsFor(guild);
  const saved = new Map(state.channels.map(c => [c.id, c]));
  const plans = [];
  let failed = 0;
  // Capture every channel before changing categories or synchronized channels.
  for (const channel of channels) {
    if (channel.id === state.incidentChannelId) continue;
    try {
      const inherited = existing && channel.permissionsLocked && saved.get(channel.parentId);
      const plan = planHide(channel, guild, saved.get(channel.id) || inherited || null);
      saved.set(channel.id, plan.saved);
      plans.push({ channel, plan });
    } catch (error) { failed++; logger.error('Could not plan channel hide', channel.id, error); }
  }
  state.channels = [...saved.values()];
  await save(client, stateKey(guild.id), state);
  let changed = 0;
  for (const { channel, plan } of plans) {
    try { await applyPlan(channel, plan, 'Emergency hide: ' + actor); changed++; }
    catch (error) { failed++; logger.error('Could not hide channel ' + channel.id, error); }
  }
  return { changed, failed, alreadyHidden: false };
}
export function hideGuildChannels(guild, client, actor) {
  return exclusive(guild.id, () => hideUnlocked(guild, client, actor));
}
export async function getAutoHideConfig(client, guildId) {
  const cached = autoCache.get(guildId);
  if (cached && Date.now() - cached.at < 5000) return cached.value;
  requireDb(client);
  const value = await client.db.get(autoKey(guildId)) || { enabled: false, threshold: 5, seconds: 10, bypassUserIds: [], clearRoles: false };
  autoCache.set(guildId, { at: Date.now(), value });
  return value;
}
export function updateAutoHideConfig(client, guildId, update) {
  return exclusive(guildId, async () => {
    requireDb(client);
    const old = await client.db.get(autoKey(guildId)) || { enabled: false, threshold: 5, seconds: 10, bypassUserIds: [], clearRoles: false };
    const value = { ...old, ...update };
    await save(client, autoKey(guildId), value);
    autoCache.set(guildId, { at: Date.now(), value });
    triggered.delete(guildId);
    clearWindows(guildId);
    return value;
  });
}
function clearWindows(guildId) {
  for (const key of windows.keys()) if (key.startsWith(guildId + ':')) windows.delete(key);
}
export function unhideGuildChannels(guild, client, actor) {
  return exclusive(guild.id, async () => {
    requireDb(client);
    const auto = await client.db.get(autoKey(guild.id));
    if (auto?.enabled) {
      const disabled = { ...auto, enabled: false };
      await save(client, autoKey(guild.id), disabled);
      autoCache.set(guild.id, { at: Date.now(), value: disabled });
    }
    triggered.delete(guild.id);
    clearWindows(guild.id);
    const state = normalizeState(await client.db.get(stateKey(guild.id)), guild.id);
    if (!state) return { nothingToRestore: true, restored: 0, failed: 0 };
    const channels = await channelsFor(guild);
    const byId = new Map(channels.map(c => [c.id, c]));
    const ordered = [...state.channels].sort((a, b) =>
      Number(byId.get(b.id)?.type === ChannelType.GuildCategory) - Number(byId.get(a.id)?.type === ChannelType.GuildCategory));
    let restored = 0, failed = 0, restoredRoles = 0, deletedIncident = false;
    for (const saved of ordered) {
      if (!saved.changes?.length) continue;
      try {
        let channel;
        try { channel = await guild.channels.fetch(saved.id, { force: true }); }
        catch (error) { if (error.code === 10003) continue; throw error; }
        if (!editable(channel)) throw new Error('Channel is unavailable for restoration.');
        const current = new Map([...channel.permissionOverwrites.cache.values()].map(o => [
          o.id, { id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }
        ]));
        for (const old of saved.changes || []) {
          const entry = current.get(old.id);
          if (!entry) continue;
          const bits = withView(entry.allow, entry.deny, old.view);
          if (!old.existed && !bits.allow && !bits.deny) current.delete(old.id);
          else current.set(old.id, { ...entry, ...bits });
        }
        await channel.permissionOverwrites.set([...current.values()], 'Restore visibility: ' + actor);
        restored++;
      } catch (error) { failed++; logger.error('Could not restore channel ' + saved.id, error); }
    }
    // Restore only roles recorded before AutoHide removed them. Preserve roles added later.
    if (state.punishment?.roleIds?.length) {
      try {
        const member = await guild.members.fetch(state.punishment.userId).catch(error => {
          if (error.code === 10007) return null;
          throw error;
        });
        if (member) {
          const roles = state.punishment.roleIds.filter(id => guild.roles.cache.has(id) && !member.roles.cache.has(id));
          if (roles.length) {
            await member.roles.add(roles, 'Restore roles after AutoHide');
            restoredRoles = roles.length;
          }
        }
      } catch (error) { failed++; logger.error('Could not restore AutoHide roles', error); }
    }
    if (!failed && state.incidentChannelId) {
      try {
        const channel = await guild.channels.fetch(state.incidentChannelId, { force: true }).catch(error => {
          if (error.code === 10003) return null;
          throw error;
        });
        if (channel) { await channel.delete('AutoHide recovery: ' + actor); deletedIncident = true; }
      } catch (error) { failed++; logger.error('Could not delete AutoHide incident channel', error); }
    }
    if (!failed && !await client.db.delete(stateKey(guild.id))) throw new Error('Could not clear the saved snapshot.');
    return { nothingToRestore: false, restored, failed, restoredRoles, deletedIncident };
  });
}
export function protectNewChannel(channel, client) {
  if (!editable(channel) || !channel.guild) return Promise.resolve();
  return exclusive(channel.guild.id, async () => {
    requireDb(client);
    const state = normalizeState(await client.db.get(stateKey(channel.guild.id)), channel.guild.id);
    if (!state) return;
    if (channel.id === state.incidentChannelId) return;
    const index = state.channels.findIndex(c => c.id === channel.id);
    const inherited = channel.permissionsLocked && state.channels.find(c => c.id === channel.parentId);
    const plan = planHide(channel, channel.guild, index < 0 ? inherited || null : state.channels[index]);
    if (index < 0) state.channels.push(plan.saved); else state.channels[index] = plan.saved;
    await save(client, stateKey(channel.guild.id), state);
    await applyPlan(channel, plan, 'Protect new channel during emergency hide');
  });
}
export function reconcileHiddenChannels(guild, client) {
  return exclusive(guild.id, async () => {
    requireDb(client);
    if (!normalizeState(await client.db.get(stateKey(guild.id)), guild.id)) return;
    return hideUnlocked(guild, client, 'startup reconciliation');
  });
}
function mentionKeys(message) {
  const mentions = message?.mentions;
  if (!mentions) return new Set();
  const keys = [...(mentions.users?.keys() || [])].map(id => 'u:' + id)
    .concat([...(mentions.roles?.keys() || [])].map(id => 'r:' + id));
  if (mentions.everyone) keys.push('everyone');
  return new Set(keys);
}
let lastSweep = 0;
async function handleAutoHideIncident(guild, client, userId, config, result) {
  const key = stateKey(guild.id);
  const state = normalizeState(await client.db.get(key), guild.id);
  if (!state) return;
  // A saved incident can survive a restart while the server is still hidden.
  if (state.incidentChannelId) return;
  let punishment = config.clearRoles ? 'Role clearing could not be applied.' : 'Role clearing is disabled.';
  if (config.clearRoles) {
    try {
      const member = await guild.members.fetch(userId);
      if (member.manageable && guild.members.me?.permissions.has(PermissionFlagsBits.ManageRoles)) {
        const roles = [...member.roles.cache.values()].filter(role => role.id !== guild.id && !role.managed && role.editable);
        if (roles.length) {
          state.punishment = { userId, roleIds: roles.map(role => role.id) };
          await save(client, key, state);
          await member.roles.remove(state.punishment.roleIds, 'AutoHide mass-ping protection');
          punishment = 'The user’s removable roles were cleared.';
        } else punishment = 'The user had no removable roles.';
      }
    } catch (error) { logger.error('Could not clear AutoHide roles', error); }
  }
  try {
    const botId = guild.members.me.id;
    const channel = await guild.channels.create({
      name: 'HvH Antinuke', type: ChannelType.GuildText,
      permissionOverwrites: [
        { id: guild.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory],
          deny: [PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessagesInThreads, PermissionFlagsBits.CreatePublicThreads, PermissionFlagsBits.CreatePrivateThreads] },
        { id: botId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }
      ], reason: 'AutoHide mass-ping incident'
    });
    state.incidentChannelId = channel.id;
    try { await save(client, key, state); }
    catch (error) { await channel.delete('Could not save AutoHide incident').catch(() => {}); throw error; }
    await channel.send({ content: 'Mass-ping activity was detected from <@' + userId + '>. ' + punishment + '\n' +
      (result.failed ? 'Some channels could not be secured. An administrator should check the bot’s permissions. ' : 'Channel access has been restricted. ') +
      'Please wait for the server owner or an authorized administrator to restore access.', allowedMentions: { parse: [] } });
  } catch (error) { logger.error('Could not publish AutoHide incident channel', error); }
}
export async function checkAutoHide(message, client, previous = null) {
  if (!message.guild || !message.author || message.author.bot || triggered.has(message.guild.id)) return;
  const current = mentionKeys(message);
  const before = previous ? mentionKeys(previous) : new Set();
  let count = [...current].filter(key => !before.has(key)).length;
  if (!count) return;
  const config = await getAutoHideConfig(client, message.guild.id);
  if (!config.enabled || (config.bypassUserIds || []).includes(message.author.id)) return;
  // @everyone and @here are already mass mentions.
  if (current.has('everyone') && !before.has('everyone')) count = Math.max(count, config.threshold);
  const now = Date.now(), windowMs = config.seconds * 1000;
  if (now - lastSweep > 60000) {
    for (const [key, value] of windows) if (now - value.at > 3600000) windows.delete(key);
    lastSweep = now;
  }
  const key = message.guild.id + ':' + message.author.id;
  const entry = windows.get(key) || { at: now, hits: [] };
  entry.hits = entry.hits.filter(hit => now - hit.at < windowMs);
  entry.hits.push({ at: now, count });
  entry.at = now;
  windows.set(key, entry);
  if (entry.hits.reduce((sum, hit) => sum + hit.count, 0) < config.threshold) return;
  triggered.add(message.guild.id);
  try {
    // Recheck the setting under the same lock used by /unhide.
    await exclusive(message.guild.id, async () => {
      const fresh = await client.db.get(autoKey(message.guild.id));
      if (!fresh?.enabled || (fresh.bypassUserIds || []).includes(message.author.id)) return;
      const result = await hideUnlocked(message.guild, client, 'AutoHide');
      await handleAutoHideIncident(message.guild, client, message.author.id, fresh, result);
      logger.warn('AutoHide activated in ' + message.guild.id + ', failed channels: ' + result.failed);
    });
    clearWindows(message.guild.id);
  } catch (error) {
    triggered.delete(message.guild.id);
    throw error;
  }
}
