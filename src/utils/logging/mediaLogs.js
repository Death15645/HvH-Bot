// mediaLogs.js — helpers for emoji, sticker, GIF, embed and forwarded message logs.

import { normalizeAttachments } from './attachmentLogs.js';
import { truncate } from './detailHelpers.js';

const MAX_EMBEDS = 5;
const MAX_STICKERS = 5;
const MAX_FORWARD_SNAPSHOTS = 3;
const MAX_EMOJI_FILES = 5;
const CUSTOM_EMOJI_REGEX = /<(a?):([A-Za-z0-9_~]{2,32}):(\d{15,25})>/g;

function toList(value) {
  if (!value) return [];
  if (Array.isArray(value)) return value;
  if (typeof value.values === 'function') {
    try {
      return [...value.values()];
    } catch {
      return [];
    }
  }
  return [];
}

export function normalizeEmbeds(embeds) {
  return toList(embeds).map((embed, index) => {
    const data = typeof embed?.toJSON === 'function' ? embed.toJSON() : (embed || {});
    return {
      index,
      type: data.type || null,
      url: data.url || null,
      title: data.title || null,
      description: data.description || null,
      image: data.image?.url || null,
      thumbnail: data.thumbnail?.url || null,
      video: data.video?.url || null,
      provider: data.provider?.name || null,
      author: data.author?.name || null,
    };
  });
}

export function embedSignature(embeds) {
  return normalizeEmbeds(embeds)
    .map((embed) => [
      embed.type,
      embed.url,
      embed.title,
      embed.description,
      embed.image,
      embed.thumbnail,
      embed.video,
      embed.provider,
      embed.author,
    ].join('|'))
    .join('~');
}

export function isGifEmbed(embed) {
  if (!embed) return false;
  const type = String(embed.type || '').toLowerCase();
  if (type === 'gifv') return true;
  const video = String(embed.video || '').toLowerCase();
  if (/\.(mp4|webm|mov)(\?|$)/.test(video)) return true;
  const url = String(embed.url || '').toLowerCase();
  if (/tenor\.com|giphy\.com|\.gif(\?|$)/.test(url)) return true;
  return false;
}

export function embedLines(embeds, { limit = MAX_EMBEDS, label = '' } = {}) {
  const list = normalizeEmbeds(embeds);
  if (list.length === 0) return [];

  const lines = list.slice(0, limit).map((embed, index) => {
    const isGif = isGifEmbed(embed);
    const kind = isGif ? 'GIF' : 'Embed';
    const title = embed.title ? ` ${embed.title}` : '';
    const parts = [kind + title];
    if (embed.url) parts.push(embed.url);
    const media = embed.video || embed.image || embed.thumbnail;
    if (media && media !== embed.url) parts.push(media);
    if (!isGif && embed.description) {
      parts.push(truncate(embed.description.replace(/\s+/g, ' '), 150));
    }
    if (embed.provider) parts.push(embed.provider);
    return `**${label}${kind} ${index + 1}:** ${parts.join(' — ')}`;
  });

  if (list.length > limit) {
    lines.push(`...and ${list.length - limit} more embed(s)`);
  }

  return lines;
}

export function normalizeStickers(stickers) {
  return toList(stickers).map((sticker) => ({
    id: sticker.id || null,
    name: sticker.name || sticker.id || 'Unknown sticker',
    url: sticker.url || null,
    format: sticker.format === undefined || sticker.format === null ? null : String(sticker.format),
  }));
}

export function stickerSignature(stickers) {
  return normalizeStickers(stickers)
    .map((sticker) => `${sticker.id}:${sticker.name}:${sticker.url}`)
    .join('|');
}

export function stickerLines(stickers, { limit = MAX_STICKERS, label = '' } = {}) {
  const list = normalizeStickers(stickers);
  if (list.length === 0) return [];

  const lines = list.slice(0, limit).map((sticker) => (
    `**${label}Sticker:** ${sticker.name}${sticker.url ? ` — ${sticker.url}` : ''}`
  ));

  if (list.length > limit) {
    lines.push(`...and ${list.length - limit} more sticker(s)`);
  }

  return lines;
}

export function normalizeForwardSnapshots(snapshots) {
  return toList(snapshots).map((snapshot) => {
    const msg = snapshot?.message || snapshot || {};
    return {
      content: msg.content || '',
      authorName: msg.author?.tag || msg.author?.username || null,
      createdTimestamp: msg.createdTimestamp || snapshot?.createdTimestamp || null,
      attachments: normalizeAttachments(msg.attachments),
      embeds: normalizeEmbeds(msg.embeds),
      stickers: normalizeStickers(msg.stickers),
    };
  });
}

export function forwardLines(snapshots, { limit = MAX_FORWARD_SNAPSHOTS } = {}) {
  const list = normalizeForwardSnapshots(snapshots);
  const lines = [];

  list.slice(0, limit).forEach((snapshot, index) => {
    const author = snapshot.authorName ? ` by ${snapshot.authorName}` : '';
    const when = snapshot.createdTimestamp
      ? ` at <t:${Math.floor(snapshot.createdTimestamp / 1000)}:f>`
      : '';
    const text = snapshot.content
      ? ` — ${truncate(snapshot.content.replace(/\s+/g, ' '), 300)}`
      : ' — *(no text)*';
    lines.push(`**Forwarded message ${index + 1}:**${author}${when}${text}`);

    const extra = [];
    if (snapshot.attachments.length > 0) extra.push(`${snapshot.attachments.length} file(s)`);
    if (snapshot.stickers.length > 0) extra.push(`${snapshot.stickers.length} sticker(s)`);
    if (snapshot.embeds.length > 0) extra.push(`${snapshot.embeds.length} embed(s)/GIF(s)`);
    if (extra.length > 0) {
      lines.push(`**Forwarded message ${index + 1} media:** ${extra.join(', ')}`);
    }
  });

  if (list.length > limit) {
    lines.push(`...and ${list.length - limit} more forwarded message(s)`);
  }

  return lines;
}

export function customEmojiList(text) {
  const seen = new Set();
  const list = [];

  for (const match of String(text || '').matchAll(CUSTOM_EMOJI_REGEX)) {
    const [, animatedFlag, name, id] = match;
    if (seen.has(id)) continue;
    seen.add(id);
    const animated = animatedFlag === 'a';
    list.push({
      id,
      name,
      animated,
      url: `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'png'}`,
    });
  }

  return list;
}

export function emojiLines(text) {
  return customEmojiList(text).map((emoji) => (
    `**Emoji:** ${emoji.name}${emoji.url ? ` — ${emoji.url}` : ''}`
  ));
}

function fileNameFromUrl(url, fallback) {
  try {
    const pathname = new URL(url).pathname;
    const name = decodeURIComponent(pathname.split('/').filter(Boolean).pop() || '');
    if (name && name.length <= 80 && /\./.test(name)) return name;
  } catch {
    // use the fallback name
  }
  return fallback;
}

function mediaItem(mediaUrl, fallbackName) {
  if (!mediaUrl) return null;
  let ext = '';
  if (/\.gif(\?|$)/i.test(mediaUrl)) ext = 'gif';
  else if (/\.mp4(\?|$)/i.test(mediaUrl)) ext = 'mp4';
  else if (/\.webm(\?|$)/i.test(mediaUrl)) ext = 'webm';

  return {
    id: fallbackName,
    name: fileNameFromUrl(mediaUrl, `${fallbackName}${ext ? `.${ext}` : ''}`),
    url: mediaUrl,
    contentType: ext === 'gif' ? 'image/gif' : ext ? 'video/mp4' : null,
    size: 0,
  };
}

export function collectMediaForCopy({ embeds = [], forwardSnapshots = [], content = '' } = {}) {
  const items = [];

  normalizeEmbeds(embeds).forEach((embed, index) => {
    const media = embed.video || embed.image || embed.thumbnail;
    if (!media || media === embed.url) return;
    const item = mediaItem(media, `embed-${index + 1}`);
    if (item) items.push(item);
  });

  normalizeForwardSnapshots(forwardSnapshots).forEach((snapshot, sIndex) => {
    snapshot.attachments.forEach((att, aIndex) => {
      if (!att.url) return;
      items.push({
        ...att,
        id: `forward-${sIndex}-${att.id || aIndex}`,
        name: att.name || `forward-${sIndex + 1}-file-${aIndex + 1}`,
      });
    });
    snapshot.embeds.forEach((embed, eIndex) => {
      const media = embed.video || embed.image || embed.thumbnail;
      if (!media || media === embed.url) return;
      const item = mediaItem(media, `forward-${sIndex + 1}-embed-${eIndex + 1}`);
      if (item) items.push(item);
    });
    customEmojiList(snapshot.content).slice(0, MAX_EMOJI_FILES).forEach((emoji) => {
      items.push({
        id: `forward-${sIndex}-emoji-${emoji.id}`,
        name: `${emoji.name}.${emoji.animated ? 'gif' : 'png'}`,
        url: emoji.url,
        contentType: emoji.animated ? 'image/gif' : 'image/png',
        size: 0,
      });
    });
  });

  customEmojiList(content).slice(0, MAX_EMOJI_FILES).forEach((emoji) => {
    items.push({
      id: `emoji-${emoji.id}`,
      name: `${emoji.name}.${emoji.animated ? 'gif' : 'png'}`,
      url: emoji.url,
      contentType: emoji.animated ? 'image/gif' : 'image/png',
      size: 0,
    });
  });

  return dedupeMedia(items);
}

export function dedupeMedia(items) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    if (!item || !item.url) continue;
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    result.push(item);
  }
  return result;
}
