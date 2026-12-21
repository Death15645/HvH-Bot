import { SlashCommandBuilder } from 'discord.js';
import { askAi, AiRequestError, splitAnswer } from '../../services/aiAnswers.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';

export { splitAnswer };

export default {
  data: new SlashCommandBuilder().setName('ask').setDescription('Ask AI a question in this channel')
    .addStringOption(o => o.setName('question').setDescription('Question sent to OpenAI')
      .setRequired(true).setMaxLength(3000))
    .setDMPermission(false),
  category: 'utility',
  async execute(interaction) {
    if (!await InteractionHelper.safeDefer(interaction)) return;
    if (!interaction.guild) return replyUserError(interaction, { type: ErrorTypes.PERMISSION, message: 'Use this command in a server.' });
    try {
      const answer = await askAi({
        guildId: interaction.guildId, userId: interaction.user.id,
        question: interaction.options.getString('question', true)
      });
      const chunks = splitAnswer(answer);
      const payload = content => ({ content, allowedMentions: { parse: [] } });
      if (!await InteractionHelper.safeEditReply(interaction, payload(chunks[0]))) return;
      for (const chunk of chunks.slice(1)) await interaction.followUp(payload(chunk));
    } catch (error) {
      if (!(error instanceof AiRequestError)) throw error;
      return replyUserError(interaction, { type: ErrorTypes.USER_INPUT, message: error.message });
    }
  }
};
