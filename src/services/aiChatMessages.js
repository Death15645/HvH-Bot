import { AiRequestError, splitAnswer } from './aiAnswers.js';
import { answerForMember } from './aiCommandAccess.js';
import { handleAiAction } from './aiCommandActions.js';
import { AI_ROLE_DENIED, canUseAi } from './aiRoleAccess.js';
import { isCommandRoleBlocked } from './commandRoleBlock.js';
import { isCommandEnabled } from './commandAccessService.js';
import { getCommandPrefix, isBotOwner, isCommandCategoryEnabled, isMaintenanceMode } from '../config/bot.js';
import { reactToAiMessage } from '../utils/messageReactions.js';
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
  const reply = (text, allowedMentions = { parse: [], repliedUser: false }) =>
    message.reply({ content: text, allowedMentions });
  if (!canUseAi(message.member, guildConfig, message.guild.id)) {
    await reply(AI_ROLE_DENIED);
    return true;
  }
  if (isCommandRoleBlocked(guildConfig, message.member, message.guild.id)) {
    await reply('🔒 Your roles are restricted from using commands.');
    return true;
  }
  if (!question) { await reply('Mention me with a question, or reply to one of my messages.'); return true; }
  try {
    if (await handleAiAction({
      client, guild: message.guild, member: message.member, channel: message.channel,
      source: message, question, prefix, sendProposal: payload => message.reply(payload)
    })) return true;
    const result = await answerForMember({
      client, guild: message.guild, member: message.member, guildConfig, question, prefix,
      context: referenced?.content || ''
    });
    if (result.denied) { await reply(result.text); return true; }
    const chunks = splitAnswer(result.text);
    await reply(chunks[0], result.allowedMentions);
    for (const chunk of chunks.slice(1)) {
      await message.channel.send({ content: chunk, allowedMentions: { parse: [] } });
    }
    await reactToAiMessage(message, result.text);
  } catch (error) {
    if (!(error instanceof AiRequestError)) logger.error('AI chat reply failed', error);
    await reply(error instanceof AiRequestError ? error.message : 'The AI could not reply. Please try again later.').catch(() => {});
  }
  return true;
}
