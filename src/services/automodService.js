import { PermissionFlagsBits } from 'discord.js';
import { logger } from '../utils/logger.js';

export const AUTOMOD_RULES = {
  invites: { label: 'Discord invites', threshold: 1, windowSeconds: 5 },
  links: { label: 'Links', threshold: 1, windowSeconds: 5 },
  spam: { label: 'Message spam', threshold: 5, windowSeconds: 5 },
  mentions: { label: 'Mass mentions', threshold: 5, windowSeconds: 5 },
  longtext: { label: 'Long messages', threshold: 1500, windowSeconds: 5 },
  bannedwords: { label: 'Banned words', threshold: 1, windowSeconds: 5 },
  masscaps: { label: 'Excessive capitals', threshold: 80, windowSeconds: 5 },
  emojispam: { label: 'Emoji spam', threshold: 10, windowSeconds: 5 },
};

export const AUTOMOD_ACTIONS = ['delete', 'warn', 'timeout', 'kick', 'ban'];

const CONFIG_KEY = (guildId) => `guild:${guildId}:automod`;
const DEFAULT_CONFIG = {
  rules: Object.fromEntries(Object.keys(AUTOMOD_RULES).map((name) => [name, {
    enabled: false,
    action: name === 'spam' ? 'timeout' : 'delete',
    threshold: AUTOMOD_RULES[name].threshold,
    windowSeconds: AUTOMOD_RULES[name].windowSeconds,
    durationMinutes: 10,
  }])),
  words: [],
  bypassRoleIds: [],
  bypassChannelIds: [],
};

const messageHistory = new Map();
const punishmentCooldowns = new Map();
const configCache = new Map();
const CONFIG_CACHE_TTL_MS = 10_000;
const EMOJI_PATTERN = /\p{Extended_Pictographic}/gu;
const URL_PATTERN = /(?:https?:\/\/|www\.)\S+|(?<![@\p{L}\p{N}])(?:[\p{L}\p{N}-]+\.)+[a-z]{2,}(?:\/\S*)?/iu;
const INVITE_PATTERN = /(?:https?:\/\/)?(?:www\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/[\w-]+/iu;

function normalizeConfig(raw) {
  const config = raw && typeof raw === 'object' ? raw : {};
  const rules = {};
  for (const [name, defaults] of Object.entries(DEFAULT_CONFIG.rules)) {
    const value = config.rules?.[name] || {};
    rules[name] = {
      ...defaults,
      ...value,
      enabled: value.enabled === true,
      action: AUTOMOD_ACTIONS.includes(value.action) ? value.action : defaults.action,
      threshold: Number.isFinite(Number(value.threshold)) ? Number(value.threshold) : defaults.threshold,
      windowSeconds: Number.isFinite(Number(value.windowSeconds)) ? Number(value.windowSeconds) : defaults.windowSeconds,
      durationMinutes: Number.isFinite(Number(value.durationMinutes)) ? Number(value.durationMinutes) : defaults.durationMinutes,
    };
  }
  return {
    rules,
    words: Array.isArray(config.words) ? config.words.filter((word) => typeof word === 'string') : [],
    bypassRoleIds: Array.isArray(config.bypassRoleIds) ? config.bypassRoleIds : [],
    bypassChannelIds: Array.isArray(config.bypassChannelIds) ? config.bypassChannelIds : [],
  };
}

export async function getAutomodConfig(client, guildId) {
  if (!client.db || typeof client.db.get !== 'function') throw new Error('Database is unavailable.');
  const cached = configCache.get(guildId);
  if (cached && Date.now() - cached.loadedAt < CONFIG_CACHE_TTL_MS) return cached.value;
  const value = normalizeConfig(await client.db.get(CONFIG_KEY(guildId), DEFAULT_CONFIG));
  configCache.set(guildId, { value, loadedAt: Date.now() });
  return value;
}

export async function saveAutomodConfig(client, guildId, config) {
  if (!client.db || typeof client.db.set !== 'function') throw new Error('Database is unavailable.');
  const value = normalizeConfig(config);
  await client.db.set(CONFIG_KEY(guildId), value);
  configCache.set(guildId, { value, loadedAt: Date.now() });
  return value;
}

export function normalizeBannedWord(value) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
}

function hasBannedWord(content, words) {
  const normalizedContent = String(content || '').normalize('NFKC').toLocaleLowerCase();
  for (const word of words) {
    const normalizedWord = normalizeBannedWord(word);
    if (!normalizedWord) continue;
    const letters = [...normalizedWord].map((character) => character.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const spacedPattern = new RegExp(`(?:^|[^\\p{L}\\p{N}])${letters.join('[\\W_]*')}(?:$|[^\\p{L}\\p{N}])`, 'iu');
    if (spacedPattern.test(normalizedContent)) return word;
  }
  return null;
}

function isBypassed(message, config) {
  if (message.member?.permissions?.has(PermissionFlagsBits.Administrator)) return true;
  if (
    config.bypassChannelIds.includes(message.channel.id) ||
    (message.channel.parentId && config.bypassChannelIds.includes(message.channel.parentId))
  ) return true;
  return message.member?.roles?.cache?.some((role) => config.bypassRoleIds.includes(role.id)) || false;
}

function historyFor(message) {
  const key = `${message.guild.id}:${message.author.id}`;
  const now = Date.now();
  const entries = (messageHistory.get(key) || []).filter((entry) => now - entry.at < 15_000);
  entries.push({ at: now, content: message.content || '' });
  if (messageHistory.size >= 20_000 && !messageHistory.has(key)) {
    messageHistory.delete(messageHistory.keys().next().value);
  }
  messageHistory.set(key, entries);
  return entries;
}

function detectViolation(ruleName, rule, message, history, config) {
  const content = message.content || '';
  switch (ruleName) {
    case 'links':
      return URL_PATTERN.test(content) ? 'Links are not allowed here.' : null;
    case 'invites':
      return INVITE_PATTERN.test(content) ? 'Discord invites are not allowed here.' : null;
    case 'spam': {
      const recent = history.filter((entry) => Date.now() - entry.at <= rule.windowSeconds * 1000);
      const identical = recent.filter((entry) => entry.content === content && content.length > 0);
      return recent.length >= rule.threshold || identical.length >= 3 ? 'Please slow down and avoid repeating messages.' : null;
    }
    case 'mentions': {
      const count = message.mentions.users.size + message.mentions.roles.size + (message.mentions.everyone ? 1 : 0);
      return count >= rule.threshold ? `Too many mentions (${count}; limit ${rule.threshold}).` : null;
    }
    case 'longtext':
      return content.length > rule.threshold ? `Message is too long (limit ${rule.threshold} characters).` : null;
    case 'bannedwords': {
      const found = hasBannedWord(content, config.words);
      return found ? 'Message contains a banned word.' : null;
    }
    case 'masscaps': {
      const letters = content.match(/[\p{L}]/gu) || [];
      const uppercase = content.match(/[\p{Lu}]/gu) || [];
      if (letters.length < 12) return null;
      const percentage = (uppercase.length / letters.length) * 100;
      return percentage >= rule.threshold ? `Too many capital letters (limit ${rule.threshold}%).` : null;
    }
    case 'emojispam': {
      const emojis = content.match(EMOJI_PATTERN) || [];
      return emojis.length >= rule.threshold ? `Too many emoji (limit ${rule.threshold}).` : null;
    }
    default:
      return null;
  }
}

async function applyAction(message, ruleName, rule, reason) {
  const cooldownKey = `${message.guild.id}:${message.author.id}:${ruleName}`;
  const now = Date.now();
  const canPunish = now - (punishmentCooldowns.get(cooldownKey) || 0) > 30_000;
  if (punishmentCooldowns.size >= 20_000 && !punishmentCooldowns.has(cooldownKey)) {
    punishmentCooldowns.delete(punishmentCooldowns.keys().next().value);
  }
  if (canPunish) punishmentCooldowns.set(cooldownKey, now);

  if (rule.action !== 'warn') {
    await message.delete().catch((error) => logger.debug(`Automod could not delete message ${message.id}: ${error.message}`));
  }

  if (!canPunish && rule.action !== 'delete') return;

  const member = message.member;
  try {
    if (rule.action === 'warn') {
      await message.channel.send({
        content: `<@${message.author.id}> ${reason}`,
        allowedMentions: { users: [message.author.id], parse: [] },
      });
    } else if (rule.action === 'timeout' && member?.moderatable) {
      const duration = Math.max(1, Math.min(40_320, rule.durationMinutes)) * 60_000;
      await member.timeout(duration, `Automod ${ruleName}: ${reason}`);
    } else if (rule.action === 'kick' && member?.kickable) {
      await member.kick(`Automod ${ruleName}: ${reason}`);
    } else if (rule.action === 'ban' && message.guild.members.me?.permissions.has(PermissionFlagsBits.BanMembers)) {
      const hierarchyOkay = message.guild.members.me.roles.highest.position > member?.roles?.highest?.position;
      if (hierarchyOkay && member?.bannable) {
        await message.guild.members.ban(message.author.id, { reason: `Automod ${ruleName}: ${reason}` });
      }
    }
  } catch (error) {
    logger.warn(`Automod action ${rule.action} failed for ${message.author.id} in ${message.guild.id}: ${error.message}`);
  }

  logger.info(`Automod rule ${ruleName} matched for ${message.author.id} in ${message.guild.id}; action=${rule.action}`);
}

export async function processAutomodMessage(message, client) {
  if (!message?.guild || message.author?.bot || message.webhookId) return false;

  try {
    const config = await getAutomodConfig(client, message.guild.id);
    if (isBypassed(message, config)) return false;

    const history = historyFor(message);
    for (const [ruleName, rule] of Object.entries(config.rules)) {
      if (!rule.enabled) continue;
      const reason = detectViolation(ruleName, rule, message, history, config);
      if (!reason) continue;
      await applyAction(message, ruleName, rule, reason);
      return true;
    }
  } catch (error) {
    logger.error(`Automod processing failed for guild ${message.guild.id}:`, error);
  }
  return false;
}

export function describeAutomodConfig(config) {
  return Object.entries(config.rules).map(([name, rule]) =>
    `**${name}**: ${rule.enabled ? 'ON' : 'off'} · ${rule.action} · limit ${rule.threshold}${name === 'masscaps' ? '%' : ''}${name === 'spam' ? ` / ${rule.windowSeconds}s` : ''}`,
  );
}
