import { pickAiEmoji } from './aiEmojis.js';

function reactionEmoji(name, fallback) {
  const value = process.env[name] || fallback;
  return value.match(/^<a?:\w+:(\d+)>$/)?.[1] || value;
}

export function aiReactionForTime(date = new Date()) {
  return pickAiEmoji('', date);
}

export async function reactToAiMessage(message, text = '') {
  try { await message?.react(pickAiEmoji(text || message?.content || '')); } catch {}
}

export async function reactToCommandSuccess(message) {
  try { await message?.react(reactionEmoji('PREFIX_SUCCESS_EMOJI', '☑️')); } catch {}
}

