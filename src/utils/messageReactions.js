import { pickAiEmoji } from './aiEmojis.js';
import { logger } from './logger.js';

const LOADING_EMOJI = { id: '953719541152759808', name: 'loading', animated: true, fallback: '⏳' };
const SUCCESS_EMOJI = { id: '865860339278413864', name: 'tick', animated: false, fallback: '✅' };
const lastWarning = new Map();

async function addCommandReaction(message, emoji) {
  if (!message?.react) return null;
  const cached = message.client?.emojis?.cache?.get(emoji.id);
  const name = cached?.name || emoji.name;
  const animated = cached?.animated ?? emoji.animated;
  const custom = `<${animated ? 'a' : ''}:${name}:${emoji.id}>`;
  try {
    return await message.react(custom);
  } catch (error) {
    const now = Date.now();
    if (now - (lastWarning.get(emoji.id) || 0) > 300000) {
      lastWarning.set(emoji.id, now);
      logger.warn('Custom command emoji unavailable; check emoji access and Add Reactions permission.', {
        emojiId: emoji.id, discordCode: error?.code
      });
    }
    try { return await message.react(emoji.fallback); } catch { return null; }
  }
}

export async function startCommandReaction(message) {
  return addCommandReaction(message, LOADING_EMOJI);
}

export async function clearCommandReaction(reaction, botId) {
  try { if (reaction && botId) await reaction.users.remove(botId); } catch {}
}

export function aiReactionForTime(date = new Date()) {
  return pickAiEmoji('', date);
}

export async function reactToAiMessage(message, text = '') {
  try { await message?.react(pickAiEmoji(text || message?.content || '')); } catch {}
}

export async function reactToCommandSuccess(message) {
  await addCommandReaction(message, SUCCESS_EMOJI);
}

