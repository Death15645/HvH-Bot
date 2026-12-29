// Watches Discord's audit log and clears the roles of anyone who does too much, too fast.
import { AuditLogEvent, PermissionFlagsBits } from 'discord.js';
import { logger } from '../utils/logger.js';
import { isBotOwner } from '../config/bot.js';

export const ANTINUKE_RULES = {
  mute: { label: 'mute', unit: 'mutes', actions: [AuditLogEvent.MemberUpdate] },
  kick: { label: 'kick', unit: 'kicks', actions: [AuditLogEvent.MemberKick, AuditLogEvent.MemberPrune] },
  ban: { label: 'ban', unit: 'bans', actions: [AuditLogEvent.MemberBanAdd] },
  channelCreate: { label: 'channel create', unit: 'channels', actions: [AuditLogEvent.ChannelCreate] },
  channelDelete: { label: 'channel delete', unit: 'channels', actions: [AuditLogEvent.ChannelDelete] },
  roleCreate: { label: 'roles create', unit: 'roles', actions: [AuditLogEvent.RoleCreate] },
  roleDelete: { label: 'roles delete', unit: 'roles', actions: [AuditLogEvent.RoleDelete] }
};

const key = guildId => `guild:${guildId}:antinuke`;
const cache = new Map();
const windows = new Map();

// Remembers which user asked the bot to act, so antinuke can count bot-run actions against that user.
const actorRecords = new Map();
const ACTOR_TTL_MS = 15_000;
const COMMAND_RULES = {
  ban: ['ban', 'target'],
  kick: ['kick', 'target'],
  timeout: ['mute', 'target'],
  massban: ['ban', 'users'],
  masskick: ['kick', 'users']
};

export function recordBotActor(guildId, userId, rule, targets = []) {
  if (!guildId || !userId || !rule) return;
  const now = Date.now();
  const list = (actorRecords.get(guildId) || []).filter(item => now - item.at < ACTOR_TTL_MS);
  list.push({ userId: String(userId), rule, targets: targets.filter(Boolean).map(String), at: now });
  if (list.length > 20) list.shift();
  actorRecords.set(guildId, list);
}

// Reads the target of a command and remembers the user who ran it.
export function trackUserCommand(guildId, userId, commandName, getOption) {
  const entry = COMMAND_RULES[String(commandName || '').toLowerCase()];
  if (!entry) return;
  const [rule, optionName] = entry;
  let value = null;
  try { value = getOption?.(optionName); } catch { value = null; }
  let targets = [];
  if (typeof value === 'string') targets = optionName === 'users' ? (value.match(/\d{17,20}/g) || []) : [value];
  else if (value?.id) targets = [value.id];
  recordBotActor(guildId, userId, rule, targets);
}

function takeBotActor(guildId, rule, targetId) {
  const now = Date.now();
  const list = (actorRecords.get(guildId) || []).filter(item => now - item.at < ACTOR_TTL_MS);
  actorRecords.set(guildId, list);
  for (let i = list.length - 1; i >= 0; i--) {
    const item = list[i];
    if (item.rule !== rule) continue;
    if (item.targets.length && targetId && !item.targets.includes(String(targetId))) continue;
    // A mass action sends one audit entry per target; keep this record fresh for all of them.
    item.at = now;
    return item.userId;
  }
  return null;
}

export async function getAntinukeConfig(client, guildId) {
  const cached = cache.get(guildId);
  if (cached) return structuredClone(cached);
  if (!client.db?.get) throw new Error('Database is unavailable.');
  const stored = await client.db.get(key(guildId), null);
  const config = { logChannelId: null, bypassUserIds: [], rules: {}, ...stored };
  cache.set(guildId, config);
  return structuredClone(config);
}

export async function saveAntinukeConfig(client, guildId, config) {
  if (!client.db?.set) throw new Error('Database is unavailable.');
  await client.db.set(key(guildId), config);
  cache.set(guildId, structuredClone(config));
  for (const id of windows.keys()) if (id.startsWith(guildId + ':')) windows.delete(id);
}

export function describeAntinuke(config) {
  return Object.entries(ANTINUKE_RULES).map(([name, spec]) => {
    const rule = config.rules[name];
    return `**${spec.label}**: ${rule?.enabled ? `ON · ${rule.limit} ${spec.unit} in ${rule.seconds}s · roles clear` : 'off'}`;
  });
}

function ruleFor(entry) {
  const found = Object.entries(ANTINUKE_RULES).find(([, spec]) => spec.actions.includes(entry.action));
  if (!found) return null;
  // A member update only counts when a timeout was given.
  if (found[0] === 'mute') {
    const change = entry.changes?.find(c => c.key === 'communication_disabled_until');
    if (!change?.new || new Date(change.new).getTime() <= Date.now()) return null;
  }
  return found[0];
}

async function clearRoles(guild, userId) {
  const member = await guild.members.fetch({ user: userId, force: true }).catch(() => null);
  if (!member) return 'FAILED: they are no longer in the server';
  const me = guild.members.me;
  if (member.roles.highest.position >= me.roles.highest.position) return 'FAILED: their role is not below mine';
  const removable = member.roles.cache.filter(role => role.id !== guild.id && !role.managed && role.editable);
  let failed = 0;
  // One call removes them all at once; fall back to one by one if it is refused.
  await member.roles.remove(removable, 'Antinuke').catch(async () => {
    for (const role of removable.values()) await member.roles.remove(role, 'Antinuke').catch(() => failed++);
  });
  // A bot's own role cannot be taken away, so its permissions are cleared instead.
  for (const role of member.roles.cache.filter(role => role.managed && role.id !== guild.id).values()) {
    if (role.editable) await role.setPermissions([], 'Antinuke').catch(() => failed++);
    else failed++;
  }
  return failed ? `partly done: ${failed} role(s) could not be cleared` : 'roles cleared';
}

async function sendLog(guild, config, text, urgent = false) {
  const channel = config.logChannelId ? await guild.channels.fetch(config.logChannelId).catch(() => null) : null;
  const sent = await channel?.send({ content: text, allowedMentions: { parse: [] } }).catch(() => null);
  // If a punishment cannot be logged (channel unset or deleted), tell the owner.
  if (!sent && urgent) {
    const owner = await guild.members.fetch(guild.ownerId).catch(() => null);
    await owner?.send({ content: `Server: ${guild.name}\n${text}`, allowedMentions: { parse: [] } }).catch(() => {});
  }
}

export async function handleAuditEntry(entry, guild, client) {
  const name = ruleFor(entry);
  let userId = entry.executorId;
  if (!name || !userId) return;
  const config = await getAntinukeConfig(client, guild.id);
  const rule = config.rules[name];
  if (!rule?.enabled) return;

  // The bot's own actions are skipped, unless a user asked the bot to do it.
  // Then the user who ran the command, button or AI tool is counted.
  if (userId === client.user.id) {
    userId = takeBotActor(guild.id, name, entry.targetId);
    if (!userId) return;
  }

  const spec = ANTINUKE_RULES[name];
  const who = `<@${userId}> (${userId})`;
  const target = entry.targetId ? ` · target ID ${entry.targetId}` : '';
  if (userId === guild.ownerId || isBotOwner(userId) || config.bypassUserIds.includes(userId)) {
    return sendLog(guild, config, `ℹ️ **${spec.label}** by ${who}${target} · bypassed`);
  }

  // Counted before any await, so a fast burst cannot slip past.
  const id = `${guild.id}:${userId}:${name}`;
  const now = Date.now();
  const times = (windows.get(id) || []).filter(time => now - time < rule.seconds * 1000);
  times.push(now);
  windows.set(id, times);
  if (times.length < rule.limit) {
    return sendLog(guild, config, `📋 **${spec.label}** by ${who}${target} · ${times.length}/${rule.limit} in ${rule.seconds}s`);
  }
  // Keep the count so later actions try again, but do not run two punishments at once.
  if (windows.has(id + ':busy')) return;
  windows.set(id + ':busy', []);
  try {
    const outcome = await clearRoles(guild, userId).catch(error => {
      logger.error('Antinuke punishment failed', error);
      return 'FAILED: ' + error.message;
    });
    await sendLog(guild, config, `🚨 **Antinuke: ${spec.label}** limit reached (${times.length} in ${rule.seconds}s)\nUser: ${who}\nPunishment: ${outcome}`, true);
  } finally { windows.delete(id + ':busy'); }
}
