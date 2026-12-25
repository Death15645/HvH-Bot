// Auto reactor: reacts with a chosen emoji on every new user message in selected channels.
import { logger } from '../utils/logger.js';

const key = guildId => `guild:${guildId}:autoreactor`;
const cache = new Map(); // guildId -> { value, at }
const CACHE_TTL_MS = 10_000;
const MAX_CHANNELS = 200;

function normalizeConfig(raw) {
  const channels = {};
  const source = raw && typeof raw === 'object' && raw.channels && typeof raw.channels === 'object' ? raw.channels : {};
  for (const [channelId, emoji] of Object.entries(source)) {
    if (/^\d{17,20}$/.test(channelId) && typeof emoji === 'string' && emoji.trim()) {
      channels[channelId] = emoji.trim();
    }
  }
  return { channels };
}

export async function getAutoReactorConfig(client, guildId) {
  const cached = cache.get(guildId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return structuredClone(cached.value);
  let raw = null;
  try {
    if (client?.db?.get) raw = await client.db.get(key(guildId), null);
  } catch (error) {
    logger.warn('Could not read auto reactor settings: ' + error.message);
  }
  const value = normalizeConfig(raw);
  cache.set(guildId, { value, at: Date.now() });
  return structuredClone(value);
}

async function saveAutoReactorConfig(client, guildId, config) {
  if (!client.db?.set) throw new Error('Database is unavailable.');
  const value = normalizeConfig(config);
  const saved = await client.db.set(key(guildId), value);
  if (saved === false) throw new Error('Database write failed.');
  cache.set(guildId, { value, at: Date.now() });
  return structuredClone(value);
}

export async function setAutoReaction(client, guildId, channelId, emoji) {
  const config = await getAutoReactorConfig(client, guildId);
  if (!config.channels[channelId] && Object.keys(config.channels).length >= MAX_CHANNELS) {
    throw new Error(`You can set auto reactions in up to ${MAX_CHANNELS} channels.`);
  }
  config.channels[channelId] = emoji;
  await saveAutoReactorConfig(client, guildId, config);
  return config;
}

export async function removeAutoReaction(client, guildId, channelId) {
  const config = await getAutoReactorConfig(client, guildId);
  if (!config.channels[channelId]) return { removed: false, config };
  delete config.channels[channelId];
  await saveAutoReactorConfig(client, guildId, config);
  return { removed: true, config };
}

export async function handleAutoReactor(message, client) {
  if (!message?.guild || !message.channel?.id || message.author?.bot || message.webhookId || message.system) return;
  try {
    const config = await getAutoReactorConfig(client, message.guild.id);
    const emoji = config.channels[message.channel.id];
    if (!emoji) return;
    await message.react(emoji);
  } catch (error) {
    logger.debug('Auto reactor could not react: ' + error.message);
  }
}
