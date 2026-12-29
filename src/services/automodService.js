import { ChannelType, PermissionFlagsBits } from 'discord.js';
import { logger } from '../utils/logger.js';
import { isBotOwner } from '../config/bot.js';

// limit: what the rule counts. window: counted over time. native: Discord can block it before it is posted.
export const AUTOMOD_RULES = {
  invites: { label: 'discord invites', native: true },
  links: { label: 'normal links', native: true },
  spam: { label: 'spam', unit: 'texts', threshold: 5, windowSeconds: 5 },
  mentions: { label: 'mention', unit: 'mentions', threshold: 5, windowSeconds: 10 },
  longtext: { label: 'long text', unit: 'words', threshold: 300 },
  bannedwords: { label: 'bannedwords', native: true },
  emojispam: { label: 'emoji spam', unit: 'emojis', threshold: 10, windowSeconds: 10 },
  attachmentspam: { label: 'attachment spam', unit: 'attachments', threshold: 5, windowSeconds: 10 }
};
export const AUTOMOD_MODES = ['delete', 'block'];
export const AUTOMOD_PUNISHMENTS = ['none', 'mute', 'kick', 'ban'];

const CONFIG_KEY = guildId => `guild:${guildId}:automod`;
const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite|dsc\.gg)\/[\w-]+/iu;
const LINK = /(?:https?:\/\/|www\.)\S+|(?<![@\p{L}\p{N}])(?:[\p{L}\p{N}-]+\.)+(?:com|net|org|gg|io|me|xyz|in|co|app|dev|tv|ru|info|shop|site|online|link|ly)(?![\p{L}\p{N}])/iu;
const NATIVE_PATTERNS = {
  invites: ['(?i)(discord\\.gg|discord(app)?\\.com/invite|dsc\\.gg)/[a-z0-9-]+'],
  links: ['(?i)(https?://|www\\.)\\S+']
};
const history = new Map();
const cooldowns = new Map();
const cache = new Map();

// Drop message history older than the longest rule window, so old messages can be freed.
setInterval(() => {
  const cutoff = Date.now() - 60_000;
  for (const [key, entries] of history) {
    if (!entries.some(entry => entry.at >= cutoff)) history.delete(key);
  }
}, 60_000).unref();

const clamp = (value, fallback, min, max) => Number.isFinite(Number(value)) ? Math.max(min, Math.min(max, Math.trunc(Number(value)))) : fallback;

function normalizeRule(name, raw = {}, legacy = false) {
  const spec = AUTOMOD_RULES[name];
  // Settings saved by the previous automod used "action" for the punishment.
  const oldPunishment = { timeout: 'mute', kick: 'kick', ban: 'ban' }[raw.action];
  return {
    enabled: raw.enabled === true,
    mode: AUTOMOD_MODES.includes(raw.mode) ? raw.mode : 'delete',
    punishment: AUTOMOD_PUNISHMENTS.includes(raw.punishment) ? raw.punishment : oldPunishment || 'none',
    muteMinutes: clamp(raw.muteMinutes ?? raw.durationMinutes, 10, 1, 40320),
    logChannelId: typeof raw.logChannelId === 'string' ? raw.logChannelId : null,
    nativeRuleId: typeof raw.nativeRuleId === 'string' ? raw.nativeRuleId : null,
    // Old long-text limits counted characters, so they are not carried over.
    threshold: spec.threshold ? clamp(legacy && name === 'longtext' ? undefined : raw.threshold, spec.threshold, 1, 2000) : 1,
    windowSeconds: spec.windowSeconds ? clamp(raw.windowSeconds, spec.windowSeconds, 1, 60) : 0
  };
}

function normalizeConfig(raw) {
  const config = raw && typeof raw === 'object' ? raw : {};
  const legacy = config.version !== 2;
  const strings = list => Array.isArray(list) ? list.filter(item => typeof item === 'string') : [];
  return {
    version: 2,
    rules: Object.fromEntries(Object.keys(AUTOMOD_RULES).map(name => [name, normalizeRule(name, config.rules?.[name], legacy)])),
    words: strings(config.words),
    bypassRoleIds: strings(config.bypassRoleIds),
    bypassChannelIds: strings(config.bypassChannelIds)
  };
}

export async function getAutomodConfig(client, guildId) {
  if (!client.db?.get) throw new Error('Database is unavailable.');
  const cached = cache.get(guildId);
  if (cached && Date.now() - cached.at < 10_000) return structuredClone(cached.value);
  const value = normalizeConfig(await client.db.get(CONFIG_KEY(guildId), null));
  cache.set(guildId, { value, at: Date.now() });
  return structuredClone(value);
}

export async function saveAutomodConfig(client, guildId, config) {
  if (!client.db?.set) throw new Error('Database is unavailable.');
  const value = normalizeConfig({ ...config, version: 2 });
  await client.db.set(CONFIG_KEY(guildId), value);
  cache.set(guildId, { value, at: Date.now() });
  return structuredClone(value);
}

// Bypassed categories are expanded into their channels, so Discord's blocking skips them too.
export function exemptChannels(guild, ids) {
  const channels = [...guild.channels.cache.values()];
  const expanded = ids.flatMap(id => {
    const channel = guild.channels.cache.get(id);
    if (!channel) return [];
    if (channel.type !== ChannelType.GuildCategory) return [id];
    return channels.filter(child => child.parentId === id).map(child => child.id);
  });
  return [...new Set(expanded)].slice(0, 50);
}

// Creates, updates or removes the Discord AutoMod rules used by "block" mode.
// Returns a list of problems; the bot still deletes matches itself when blocking is unavailable.
export async function syncNativeRules(client, guild) {
  const config = await getAutomodConfig(client, guild.id);
  const problems = [];
  let existing;
  try { existing = await guild.autoModerationRules.fetch(); }
  catch { return ['Blocking needs my Manage Server permission.']; }
  for (const [name, spec] of Object.entries(AUTOMOD_RULES)) {
    if (!spec.native) continue;
    const rule = config.rules[name];
    const title = 'HvH Automod: ' + name;
    const current = existing.get(rule.nativeRuleId) || existing.find(item => item.name === title);
    const words = name === 'bannedwords' ? config.words.filter(word => word.length <= 60) : [];
    const wanted = rule.enabled && rule.mode === 'block' && (name !== 'bannedwords' || words.length);
    try {
      if (!wanted) {
        if (current) await current.delete('Automod blocking turned off');
        rule.nativeRuleId = null;
        continue;
      }
      const data = {
        name: title,
        enabled: true,
        triggerMetadata: name === 'bannedwords' ? { keywordFilter: words } : { regexPatterns: NATIVE_PATTERNS[name] },
        actions: [{ type: 1 }], // block the message
        exemptRoles: config.bypassRoleIds.filter(id => guild.roles.cache.has(id)).slice(0, 20),
        exemptChannels: exemptChannels(guild, config.bypassChannelIds)
      };
      const saved = current ? await current.edit(data)
        : await guild.autoModerationRules.create({ ...data, eventType: 1, triggerType: 1 });
      rule.nativeRuleId = saved.id;
    } catch (error) {
      logger.warn(`Could not sync AutoMod rule ${name}: ${error.message}`);
      problems.push(`Discord would not set up blocking for ${spec.label}: ${error.message}`);
    }
  }
  await saveAutomodConfig(client, guild.id, config);
  return problems;
}

export function normalizeBannedWord(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function hasBannedWord(content, words) {
  const text = content.normalize('NFKC').toLocaleLowerCase();
  return words.some(word => {
    const letters = [...normalizeBannedWord(word)];
    // Also catches spaced or punctuated spellings such as b.a.d
    return letters.length > 0 && new RegExp(`(?<![\\p{L}\\p{N}])${letters.join('[^\\p{L}\\p{N}]*')}(?![\\p{L}\\p{N}])`, 'u').test(text);
  });
}

export function countIn(name, content) {
  if (name === 'spam') return 1;
  if (name === 'mentions') return (content.match(/<@[!&]?\d+>|@everyone|@here/g) || []).length;
  if (name === 'emojispam') return (content.match(/<a?:\w+:\d+>|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic})*/gu) || []).length;
  return content.split(/\s+/).filter(Boolean).length;
}

function isBypassed(member, channel, config) {
  if (isBotOwner(member?.id || member?.user?.id)) return true;
  if (member?.permissions?.has(PermissionFlagsBits.Administrator)) return true;
  if (config.bypassChannelIds.includes(channel?.id) || config.bypassChannelIds.includes(channel?.parentId)) return true;
  return member?.roles?.cache?.some(role => config.bypassRoleIds.includes(role.id)) || false;
}

async function punish(guild, userId, member, name, rule) {
  if (rule.punishment === 'none') return 'none';
  const key = `${guild.id}:${userId}:${name}`;
  if (Date.now() - (cooldowns.get(key) || 0) < 30_000) return null; // already handled
  cooldowns.set(key, Date.now());
  if (cooldowns.size > 20_000) cooldowns.delete(cooldowns.keys().next().value);
  const reason = 'Automod: ' + AUTOMOD_RULES[name].label;
  try {
    if (rule.punishment === 'mute' && member?.moderatable) {
      await member.timeout(rule.muteMinutes * 60_000, reason);
      return `muted for ${rule.muteMinutes} minute(s)`;
    }
    if (rule.punishment === 'kick' && member?.kickable) { await member.kick(reason); return 'kicked'; }
    if (rule.punishment === 'ban' && member?.bannable) { await guild.members.ban(userId, { reason }); return 'banned'; }
  } catch (error) { logger.warn(`Automod ${rule.punishment} failed: ${error.message}`); }
  cooldowns.delete(key);
  return `${rule.punishment} FAILED (check my permissions and role position)`;
}

async function report(guild, userId, username, channelId, name, rule, outcome, content) {
  if (!rule.logChannelId) return;
  try {
    const channel = await guild.channels.fetch(rule.logChannelId);
    const shown = String(content || '').replace(/`/g, "'").slice(0, 900) || '(no text)';
    await channel.send({
      content: `🛡️ **Automod: ${AUTOMOD_RULES[name].label}**\nUser: <@${userId}> (${username || 'Unknown'})\nChannel: <#${channelId}>\nMessage: ${outcome.message}\nPunishment: ${outcome.punishment}\n\`\`\`\n${shown}\n\`\`\``,
      allowedMentions: { parse: [] }
    });
  } catch (error) { logger.warn(`Automod could not write to the ${name} log channel: ${error.message}`); }
}

const remove = message => message.delete().then(() => true).catch(() => false);

export async function processAutomodMessage(message, client, { edited = false } = {}) {
  if (!message?.guild || message.author?.bot || message.webhookId) return false;
  try {
    const config = await getAutomodConfig(client, message.guild.id);
    if (isBypassed(message.member, message.channel, config)) return false;
    const content = message.content || '';
    const now = Date.now();
    const key = `${message.guild.id}:${message.author.id}`;
    const recent = (history.get(key) || []).filter(entry => now - entry.at < 60_000);
    const messageAttachments = message.attachments?.size || 0;
    if (!edited) {
      recent.push({ at: now, content, message, attachments: messageAttachments });
      history.set(key, recent.slice(-100));
      if (history.size > 5_000) history.delete(history.keys().next().value);
    }

    for (const [name, spec] of Object.entries(AUTOMOD_RULES)) {
      const rule = config.rules[name];
      if (!rule.enabled) continue;
      let burst = [];
      if (name === 'invites' && !INVITE.test(content)) continue;
      if (name === 'links' && !LINK.test(content)) continue;
      if (name === 'bannedwords' && !hasBannedWord(content, config.words)) continue;
      if (name === 'longtext' && countIn(name, content) <= rule.threshold) continue;
      if (spec.windowSeconds) {
        const entryCount = entry => name === 'attachmentspam'
          ? (entry.attachments || 0)
          : countIn(name, entry.content);
        const own = name === 'attachmentspam' ? messageAttachments : countIn(name, content);
        if (edited || !own) continue;
        burst = recent.filter(entry => now - entry.at <= rule.windowSeconds * 1000 && entryCount(entry) > 0);
        // The limit is what is allowed: going over it triggers the rule.
        if (burst.reduce((sum, entry) => sum + entryCount(entry), 0) <= rule.threshold) continue;
      }
      let deleted = await remove(message);
      // "block" on a time-based rule also removes the earlier messages of the burst.
      if (rule.mode === 'block' && burst.length) {
        for (const entry of burst) if (entry.message.id !== message.id) await remove(entry.message);
      }
      const punishment = await punish(message.guild, message.author.id, message.member, name, rule);
      if (punishment !== null) {
        await report(message.guild, message.author.id, message.author.username, message.channel.id, name, rule,
          { message: deleted ? 'deleted' : 'could NOT be deleted', punishment }, content);
      }
      return true;
    }
  } catch (error) { logger.error(`Automod failed in guild ${message.guild.id}:`, error); }
  return false;
}

// Discord blocked a message for one of our rules: apply the punishment and log it.
export async function handleBlockedMessage(execution, client) {
  const { guild, userId, channelId, ruleId, content } = execution;
  if (execution.action?.type !== 1) return;
  const config = await getAutomodConfig(client, guild.id);
  const name = Object.keys(config.rules).find(key => config.rules[key].nativeRuleId === ruleId);
  if (!name || !config.rules[name].enabled) return;
  const rule = config.rules[name];
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member || isBypassed(member, guild.channels.cache.get(channelId), config)) return;
  const punishment = await punish(guild, userId, member, name, rule);
  if (punishment !== null) await report(guild, userId, member?.user?.username || 'Unknown', channelId, name, rule, { message: 'blocked before posting', punishment }, content);
}

export function describeAutomodConfig(config) {
  return Object.entries(config.rules).map(([name, rule]) => {
    const spec = AUTOMOD_RULES[name];
    const limit = spec.unit ? ` · over ${rule.threshold} ${spec.unit}${rule.windowSeconds ? ` in ${rule.windowSeconds}s` : ''}` : '';
    const punishment = rule.punishment === 'mute' ? `mute ${rule.muteMinutes}m` : rule.punishment;
    return `**${spec.label}**: ${rule.enabled ? 'ON' : 'off'} · ${limit.slice(3)}${limit ? ' · ' : ''}punishment ${punishment} · ${rule.mode} · log ${rule.logChannelId ? `<#${rule.logChannelId}>` : 'none'}`;
  });
}
