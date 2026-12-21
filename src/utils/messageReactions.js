function reactionEmoji(name, fallback) {
  const value = process.env[name] || fallback;
  return value.match(/^<a?:\w+:(\d+)>$/)?.[1] || value;
}

export function aiReactionForTime(date = new Date()) {
  let hour = date.getUTCHours();
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: process.env.AI_REACTION_TIMEZONE || 'UTC', hour: '2-digit', hourCycle: 'h23'
    });
    hour = Number(formatter.formatToParts(date).find(part => part.type === 'hour')?.value ?? hour);
  } catch {}
  if (hour >= 5 && hour < 12) return '☀️';
  if (hour >= 12 && hour < 18) return '⚡';
  if (hour >= 18 && hour < 22) return '🌆';
  return '🌙';
}

export async function reactToAiMessage(message) {
  try { await message?.react(aiReactionForTime()); } catch {}
}

export async function reactToCommandSuccess(message) {
  try { await message?.react(reactionEmoji('PREFIX_SUCCESS_EMOJI', '☑️')); } catch {}
}
