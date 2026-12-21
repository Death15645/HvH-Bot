function reactionEmoji(name, fallback) {
  const value = process.env[name] || fallback;
  return value.match(/^<a?:\w+:(\d+)>$/)?.[1] || value;
}

export async function reactToAiMessage(message) {
  try { await message?.react(reactionEmoji('AI_REACTION_EMOJI', '⚡')); } catch {}
}

export async function reactToCommandSuccess(message) {
  try { await message?.react(reactionEmoji('PREFIX_SUCCESS_EMOJI', '☑️')); } catch {}
}
