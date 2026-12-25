// attachmentLogs.js — copies deleted or edited message files into the log message.

import { AttachmentBuilder } from 'discord.js';
import { formatBytes, truncate } from './detailHelpers.js';

const MAX_FILES = 10;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 15000;
const IMAGE_EXTENSIONS = /\.(png|jpe?g|gif|webp|bmp|avif)$/i;

function toArray(attachments) {
  if (!attachments) return [];
  if (Array.isArray(attachments)) return attachments;
  if (typeof attachments.values === 'function') {
    try {
      return [...attachments.values()];
    } catch {
      return [];
    }
  }
  return [];
}

export function normalizeAttachments(attachments) {
  return toArray(attachments).map((att, index) => ({
    id: att.id || `attachment-${index}`,
    name: att.name || att.filename || `file-${index + 1}`,
    url: att.url || att.proxyURL || null,
    proxyURL: att.proxyURL || null,
    contentType: att.contentType || null,
    size: Number(att.size) || 0,
  }));
}

export function isImageAttachment(att) {
  if (!att) return false;
  const type = String(att.contentType || '').toLowerCase();
  if (type.startsWith('image/')) return true;
  return IMAGE_EXTENSIONS.test(String(att.name || ''));
}

export function attachmentSummaryLines(attachments, { limit = 10 } = {}) {
  const list = normalizeAttachments(attachments);
  if (list.length === 0) return [];

  const lines = list.slice(0, limit).map((att, index) => {
    const size = att.size ? ` (${formatBytes(att.size)})` : '';
    const url = att.url ? ` — ${att.url}` : '';
    return `**File ${index + 1}:** ${att.name}${size}${url}`;
  });

  if (list.length > limit) {
    lines.push(`...and ${list.length - limit} more file(s)`);
  }

  return lines;
}

function safeFileName(name, usedNames, index) {
  let base = String(name || `file-${index + 1}`)
    .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
    .trim() || `file-${index + 1}`;

  if (base.length > 120) {
    const dot = base.lastIndexOf('.');
    if (dot > 0) {
      base = `${base.slice(0, 100)}${base.slice(dot)}`;
    } else {
      base = base.slice(0, 120);
    }
  }

  let finalName = base;
  let counter = 2;
  while (usedNames.has(finalName.toLowerCase())) {
    const dot = base.lastIndexOf('.');
    finalName = dot > 0
      ? `${base.slice(0, dot)}-${counter}${base.slice(dot)}`
      : `${base}-${counter}`;
    counter += 1;
  }

  usedNames.add(finalName.toLowerCase());
  return finalName;
}

export async function buildAttachmentLogFiles(attachments) {
  const list = normalizeAttachments(attachments);
  const files = [];
  const lines = [];
  const usedNames = new Set();
  let totalBytes = 0;
  let imageRef = null;

  for (let index = 0; index < list.length; index += 1) {
    const att = list[index];
    const header = `**File ${index + 1}:** ${att.name}${att.size ? ` (${formatBytes(att.size)})` : ''}`;
    const link = att.url ? ` — ${att.url}` : '';

    if (!att.url) {
      lines.push(`${header} — link is not available`);
      continue;
    }

    if (files.length >= MAX_FILES) {
      lines.push(`${header}${link} — not copied (too many files)`);
      continue;
    }

    if (att.size && att.size > MAX_FILE_BYTES) {
      lines.push(`${header}${link} — not copied (file is too large)`);
      continue;
    }

    if (totalBytes >= MAX_TOTAL_BYTES) {
      lines.push(`${header}${link} — not copied (total size is too large)`);
      continue;
    }

    try {
      const response = await fetch(att.url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const buffer = Buffer.from(await response.arrayBuffer());

      if (buffer.length > MAX_FILE_BYTES || totalBytes + buffer.length > MAX_TOTAL_BYTES) {
        lines.push(`${header}${link} — not copied (file is too large)`);
        continue;
      }

      const fileName = safeFileName(att.name, usedNames, index);
      files.push(new AttachmentBuilder(buffer, { name: fileName }));
      totalBytes += buffer.length;
      lines.push(`${header}${link} — copied to this log`);

      if (!imageRef && isImageAttachment(att)) {
        imageRef = `attachment://${fileName}`;
      }
    } catch (error) {
      lines.push(`${header}${link} — could not be copied (${truncate(error?.message || 'download failed', 80)})`);
    }
  }

  return { files, lines, imageRef, count: list.length };
}
