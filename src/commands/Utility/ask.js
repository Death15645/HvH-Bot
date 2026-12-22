import { SlashCommandBuilder } from 'discord.js';
import { AiRequestError, splitAnswer } from '../../services/aiAnswers.js';
import { answerForMember } from '../../services/aiCommandAccess.js';
import { handleAiAction } from '../../services/aiCommandActions.js';
import { AI_ROLE_DENIED, canUseAi } from '../../services/aiRoleAccess.js';
import { isCommandRoleBlocked } from '../../services/commandRoleBlock.js';
import { reactToAiMessage } from '../../utils/messageReactions.js';
import { getCommandPrefix } from '../../config/bot.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';

export { splitAnswer };

export default {
  data: new SlashCommandBuilder().setName('ask').setDescription('Ask AI a question in this channel')
    .addStringOption(o => o.setName('question').setDescription('Question sent to OpenAI')
      .setRequired(true).setMaxLength(3000))
    .setDMPermission(false),
  category: 'utility',
  async execute(interaction, guildConfig, client) {
    const question = interaction.options.getString('question', true);
    const prefix = guildConfig?.prefix || getCommandPrefix();
    if (!await InteractionHelper.safeDefer(interaction)) return;
    if (!interaction.guild) return replyUserError(interaction, { type: ErrorTypes.PERMISSION, message: 'Use this command in a server.' });
    if (!canUseAi(interaction.member, guildConfig, interaction.guildId)) {
      interaction._commandFailed = true;
      return InteractionHelper.safeEditReply(interaction, { content: AI_ROLE_DENIED, allowedMentions: { parse: [] } });
    }
    if (isCommandRoleBlocked(guildConfig, interaction.member, interaction.guildId)) {
      interaction._commandFailed = true;
      return InteractionHelper.safeEditReply(interaction, { content: '🔒 Your roles are restricted from using commands.' });
    }
    try {
      if (await handleAiAction({
        client, guild: interaction.guild, member: interaction.member, channel: interaction.channel,
        source: interaction._responseCoordinator?.message, question, prefix,
        sendProposal: payload => interaction.editReply(payload)
      })) return;
      const result = await answerForMember({
        client, guild: interaction.guild, member: interaction.member, permissions: interaction.memberPermissions,
        guildConfig, question, prefix
      });
      if (interaction._isPrefixCommand) interaction._aiReactionText = result.text;
      const chunks = splitAnswer(result.text);
      const payload = content => ({ content, allowedMentions: { parse: [] } });
      const first = payload(chunks[0]);
      if (result.allowedMentions) first.allowedMentions = result.allowedMentions;
      if (result.denied) interaction._commandFailed = true;
      if (!await InteractionHelper.safeEditReply(interaction, first)) return;
      for (const chunk of chunks.slice(1)) await interaction.followUp(payload(chunk));
      if (!interaction._isPrefixCommand) {
        const reply = await interaction.fetchReply().catch(() => null);
        await reactToAiMessage(reply, result.text);
      }
    } catch (error) {
      if (!(error instanceof AiRequestError)) throw error;
      return replyUserError(interaction, { type: ErrorTypes.USER_INPUT, message: error.message });
    }
  }
};
