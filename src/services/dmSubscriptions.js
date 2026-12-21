export const subscriptionKey = (guildId, userId) => 'temp:dm-sub:' + guildId + ':' + userId;
export const subscriptionPrefix = guildId => 'temp:dm-sub:' + guildId + ':';
export async function setSubscription(client, guildId, userId, enabled) {
  const key = subscriptionKey(guildId, userId);
  const result = enabled ? await client.db.set(key, true) : await client.db.delete(key);
  if (!result) throw new Error('Could not save notification preference.');
}
export async function getSubscribers(client, guildId) {
  const prefix = subscriptionPrefix(guildId);
  const keys = await client.db.list(prefix);
  return [...new Set(keys.filter(k => k.startsWith(prefix)).map(k => k.slice(prefix.length)).filter(id => /^\d{17,20}$/.test(id)))];
}
