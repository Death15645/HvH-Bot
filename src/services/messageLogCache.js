// messageLogCache.js — keeps short message snapshots so deleted or edited
// messages still have their text and files when the log is sent.

import { normalizeEmbeds, normalizeForwardSnapshots } from '../utils/logging/mediaLogs.js';

const MAX_ENTRIES = 2000;
const TTL_MS = 30 * 60 * 1000;
const cache = new Map();

function keyFor(guildId, messageId) {
  return `${guildId}:${messageId}`;
}

export function snapshotMessage(message) {
  return {
    content: message.content ?? '',
    authorId: message.author?.id ?? null,
    authorTag: message.author?.tag ?? message.author?.username ?? null,
    channelId: message.channelId ?? message.channel?.id ?? null,
    createdTimestamp: message.createdTimestamp ?? Date.now(),
    cachedAt: Date.now(),
    attachments: message.attachments
      ? [...message.attachments.values()].map((att) => ({
        id: att.id,
        name: att.name,
        url: att.url,
        proxyURL: att.proxyURL,
        contentType: att.contentType,
        size: att.size,
      }))
      : [],
    stickers: message.stickers
      ? [...message.stickers.values()].map((sticker) => ({
        id: sticker.id,
        name: sticker.name,
        url: sticker.url,
      }))
      : [],
    embeds: normalizeEmbeds(message.embeds),
    forwardSnapshots: message.messageSnapshots && message.messageSnapshots.size > 0
      ? normalizeForwardSnapshots(message.messageSnapshots)
      : [],
  };
}

export function cacheMessageForLogs(message) {
  if (!message?.guild || !message.id) return;

  const key = keyFor(message.guild.id, message.id);
  if (cache.has(key)) {
    cache.delete(key);
  }
  cache.set(key, snapshotMessage(message));

  if (cache.size > MAX_ENTRIES) {
    const now = Date.now();
    for (const [entryKey, entry] of cache.entries()) {
      if (now - entry.cachedAt > TTL_MS) {
        cache.delete(entryKey);
      }
      if (cache.size <= MAX_ENTRIES) break;
    }
  }

  while (cache.size > MAX_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }
}

export function getCachedMessageForLogs(guildId, messageId) {
  if (!guildId || !messageId) return null;

  const key = keyFor(guildId, messageId);
  const entry = cache.get(key);
  if (!entry) return null;

  if (Date.now() - entry.cachedAt > TTL_MS) {
    cache.delete(key);
    return null;
  }

  return entry;
}

export function deleteCachedMessageForLogs(guildId, messageId) {
  if (!guildId || !messageId) return;
  cache.delete(keyFor(guildId, messageId));
}
