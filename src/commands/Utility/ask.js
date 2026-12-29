import { SlashCommandBuilder } from 'discord.js';
import { AiRequestError, splitAnswer } from '../../services/aiAnswers.js';
import { runAgent } from '../../services/aiAgent.js';
import { AI_ROLE_DENIED, canUseAi } from '../../services/aiRoleAccess.js';
import { getCommandPrefix } from '../../config/bot.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';

export { splitAnswer };

export default {
  data: new SlashCommandBuilder().setName('ask').setDescription('Ask AI a question, or attach an image or file to analyze')
    .addStringOption(o => o.setName('question').setDescription('Question for the AI (optional when you attach a file)')
      .setRequired(false).setMaxLength(3000))
    .addAttachmentOption(o => o.setName('file').setDescription('Image or file for the AI to read').setRequired(false))
    .setDMPermission(false),
  category: 'utility',
  async execute(interaction, guildConfig, client) {
    const question = interaction.options.getString('question') || '';
    const optionFile = interaction.options.getAttachment?.('file') || null;
    const sourceMessage = interaction._responseCoordinator?.message || null;
    const attachments = [optionFile, ...(sourceMessage?.attachments?.values?.() || [])].filter(Boolean);
    const prefix = guildConfig?.prefix || getCommandPrefix();
    if (!await InteractionHelper.safeDefer(interaction)) return;
    if (!question.trim() && !attachments.length) {
      interaction._commandFailed = true;
      return InteractionHelper.safeEditReply(interaction, { content: 'Give me a question, or attach an image or file to read.' });
    }
    if (!interaction.guild) return replyUserError(interaction, { type: ErrorTypes.PERMISSION, message: 'Use this command in a server.' });
    if (!canUseAi(interaction.member, guildConfig, interaction.guildId)) {
      interaction._commandFailed = true;
      return InteractionHelper.safeEditReply(interaction, { content: AI_ROLE_DENIED, allowedMentions: { parse: [] } });
    }
    try {
      const result = await runAgent({
        client, guild: interaction.guild, member: interaction.member, channel: interaction.channel,
        source: sourceMessage, question, prefix, attachments
      });
      if (interaction._isPrefixCommand) interaction._aiReactionText = result.text;
      const chunks = splitAnswer(result.text);
      const payload = content => ({ content, allowedMentions: { parse: [] } });
      const first = payload(chunks[0]);
      if (result.allowedMentions) first.allowedMentions = result.allowedMentions;
      if (!await InteractionHelper.safeEditReply(interaction, first)) return;
      for (const chunk of chunks.slice(1)) await interaction.followUp(payload(chunk));
    } catch (error) {
      if (!(error instanceof AiRequestError)) throw error;
      return replyUserError(interaction, { type: ErrorTypes.USER_INPUT, message: error.message });
    }
  }
};
