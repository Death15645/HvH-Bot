import { askAi, AiRequestError, splitAnswer } from './aiAnswers.js';
import { buildBotKnowledge } from './aiCommandKnowledge.js';
import { isCommandEnabled } from './commandAccessService.js';
import { getCommandPrefix, isBotOwner, isCommandCategoryEnabled, isMaintenanceMode } from '../config/bot.js';
import { startMessageReaction, finishMessageReaction } from '../utils/messageReactions.js';
import { logger } from '../utils/logger.js';

export async function handleAiChatMessage(message, client, guildConfig) {
  const botId = client.user?.id;
  if (!botId || !message.guild || message.author.bot) return false;
  const prefix = guildConfig?.prefix || getCommandPrefix();
  if (message.content?.startsWith(prefix)) return false;
  const content = message.content || '';
  const directMention = message.mentions?.users?.has(botId) &&
    (content.includes('<@' + botId + '>') || content.includes('<@!' + botId + '>'));
  let referenced = null;
  if (message.reference?.messageId) {
    referenced = await message.fetchReference().catch(() => null);
    if (referenced?.author?.id !== botId) referenced = null;
  }
  if (!directMention && !referenced) return false;

  const command = client.commands.get('ask');
  if (!command || !isCommandCategoryEnabled(command.category) ||
      (isMaintenanceMode() && !isBotOwner(message.author.id)) ||
      !await isCommandEnabled(client, message.guild.id, 'ask', command.category)) return false;

  const question = content.replaceAll('<@' + botId + '>', '').replaceAll('<@!' + botId + '>', '').trim();
  const reply = text => message.reply({ content: text, allowedMentions: { parse: [], repliedUser: false } });
  if (!question) { await reply('Mention me with a question, or reply to one of my messages.'); return true; }
  const loading = await startMessageReaction(message);
  try {
    const answer = await askAi({
      guildId: message.guild.id, userId: message.author.id, question,
      context: referenced?.content || '',
      botKnowledge: buildBotKnowledge(client, question, { prefix, context: referenced?.content || '', guildConfig })
    });
    const chunks = splitAnswer(answer);
    await reply(chunks[0]);
    for (const chunk of chunks.slice(1)) {
      await message.channel.send({ content: chunk, allowedMentions: { parse: [] } });
    }
  } catch (error) {
    if (!(error instanceof AiRequestError)) logger.error('AI chat reply failed', error);
    await reply(error instanceof AiRequestError ? error.message : 'The AI could not reply. Please try again later.').catch(() => {});
  } finally {
    await finishMessageReaction(message, loading, { silent: true });
  }
  return true;
}
