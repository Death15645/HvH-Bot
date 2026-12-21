function reactionEmoji(name, fallback) {
  const value = process.env[name] || fallback;
  return value.match(/^<a?:\w+:(\d+)>$/)?.[1] || value;
}

export async function startMessageReaction(message) {
  try { return await message.react(reactionEmoji('PREFIX_LOADING_EMOJI', '🔄')); }
  catch { return null; }
}

export async function finishMessageReaction(message, loading, { success = false, silent = false } = {}) {
  if (!loading) return;
  try { await loading.users.remove(message.client.user.id); } catch {}
  if (success && !silent) {
    try { await message.react(reactionEmoji('PREFIX_SUCCESS_EMOJI', '☑️')); } catch {}
  }
}
