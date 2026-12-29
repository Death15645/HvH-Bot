// Turns Discord attachments into model input parts:
// images stay images, text-like files become text, PDFs go as files (OpenAI only).
import { logger } from '../utils/logger.js';

const MAX_FILES = 8;
const MAX_IMAGES_GROQ = 3;   // Groq vision limit per request
const MAX_IMAGES_OPENAI = 5;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_PDF_BYTES = 12 * 1024 * 1024;
const MAX_TEXT_BYTES = 512 * 1024;
const MAX_TEXT_CHARS = 12000;

const TEXT_TYPES = [/^text\//, /json/, /xml/, /javascript/, /ecmascript/, /x-python/, /yaml/, /csv/, /markdown/, /typescript/, /x-sh/];
const TEXT_EXT = /\.(txt|md|markdown|json|jsonl|csv|tsv|log|yml|yaml|xml|html|htm|css|js|mjs|cjs|ts|tsx|jsx|py|java|c|cpp|h|hpp|cs|go|rs|rb|php|sh|ps1|bat|sql|ini|toml|conf|env|gitignore)$/i;

async function download(url, maxBytes) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('Download failed (' + res.status + ')');
  const length = Number(res.headers.get('content-length') || 0);
  if (length && length > maxBytes) throw new Error('File is too large');
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > maxBytes) throw new Error('File is too large');
  return buf;
}

export function isImageAttachment(file) {
  return Boolean(file?.contentType?.startsWith('image/'));
}

function isTextFile(file) {
  const type = (file.contentType || '').toLowerCase();
  const name = file.name || '';
  if (type.startsWith('image/') || type.startsWith('video/') || type.startsWith('audio/')) return false;
  if (TEXT_TYPES.some(pattern => pattern.test(type))) return true;
  return TEXT_EXT.test(name);
}

function isPdfFile(file) {
  return (file.contentType || '').toLowerCase() === 'application/pdf' || /\.pdf$/i.test(file.name || '');
}

// Returns { parts, notes, hasImage } for the Responses API user content array.
export async function buildAttachmentParts(attachments, { groq = false } = {}) {
  const parts = [];
  const notes = [];
  const files = (attachments || []).filter(Boolean).slice(0, MAX_FILES);
  const maxImages = groq ? MAX_IMAGES_GROQ : MAX_IMAGES_OPENAI;
  let imageCount = 0;
  let textBudget = MAX_TEXT_CHARS;

  for (const file of files) {
    const name = file.name || 'file';
    const type = (file.contentType || '').toLowerCase();
    try {
      if (type.startsWith('image/')) {
        if (imageCount >= maxImages) {
          notes.push(name + ': image skipped (limit ' + maxImages + ' images per message)');
          continue;
        }
        const buf = await download(file.url, MAX_IMAGE_BYTES);
        parts.push({
          type: 'input_image',
          image_url: 'data:' + (type || 'image/png') + ';base64,' + buf.toString('base64'),
          detail: 'auto',
        });
        imageCount++;
        notes.push(name + ': image attached');
      } else if (isPdfFile(file)) {
        if (groq) {
          notes.push(name + ': PDF could not be read by the current AI model');
          continue;
        }
        const buf = await download(file.url, MAX_PDF_BYTES);
        parts.push({
          type: 'input_file',
          filename: name,
          file_data: 'data:application/pdf;base64,' + buf.toString('base64'),
        });
        notes.push(name + ': PDF attached');
      } else if (isTextFile(file)) {
        if (textBudget <= 0) {
          notes.push(name + ': text skipped (total text limit reached)');
          continue;
        }
        const buf = await download(file.url, MAX_TEXT_BYTES);
        const text = buf.toString('utf8').slice(0, textBudget);
        textBudget -= text.length;
        parts.push({ type: 'input_text', text: '--- Attached file: ' + name + ' ---\n' + text + '\n--- End of ' + name + ' ---' });
        notes.push(name + ': text file read (' + text.length + ' chars)');
      } else {
        notes.push(name + ': unsupported file type (' + (type || 'unknown') + ')');
      }
    } catch (error) {
      logger.debug('AI attachment skipped: ' + name + ' (' + error.message + ')');
      notes.push(name + ': could not be read (' + error.message + ')');
    }
  }

  return { parts, notes, hasImage: imageCount > 0 };
}
