import { fileURLToPath } from 'url';
import { pickAiEmoji } from './aiEmojis.js';
import { logger } from './logger.js';

// The bot owns this emoji (application emoji), so it works in every server.
const EMOJI_NAME = 'hvh_loading';
const EMOJI_FILE = fileURLToPath(new URL('../../assets/loading.gif', import.meta.url));
const FALLBACK = '\u23F3';
let loadingEmoji = null;

export function loadLoadingEmoji(client) {
  if (!loadingEmoji) loadingEmoji = (async () => {
    const all = await client.application.emojis.fetch();
    const emoji = all.find(e => e.name === EMOJI_NAME) ||
      await client.application.emojis.create({ name: EMOJI_NAME, attachment: EMOJI_FILE });
    return emoji.toString();
  })().catch(error => {
    loadingEmoji = null;
    logger.warn('Could not set up the loading emoji: ' + error.message);
    return FALLBACK;
  });
  return loadingEmoji;
}

export async function startCommandReaction(message) {
  if (!message?.react) return null;
  try { return await message.react(await loadLoadingEmoji(message.client)); }
  catch (error) {
    logger.warn('Could not add the loading reaction; check Add Reactions permission.', { discordCode: error?.code });
    return null;
  }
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


