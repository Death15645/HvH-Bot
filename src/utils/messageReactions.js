import { pickAiEmoji } from './aiEmojis.js';

function reactionEmoji(name, fallback) {
  const value = process.env[name] || fallback;
  return value;
}

const LOADING_EMOJI = '<a:loading:953719541152759808>';
const SUCCESS_EMOJI = '<:tick:865860339278413864>';

export async function startCommandReaction(message) {
  try {
    return await message?.react(reactionEmoji('PREFIX_LOADING_EMOJI', LOADING_EMOJI));
  } catch { return null; }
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
  try { await message?.react(reactionEmoji('PREFIX_SUCCESS_EMOJI', SUCCESS_EMOJI)); } catch {}
}

