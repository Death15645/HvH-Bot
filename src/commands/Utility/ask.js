import { SlashCommandBuilder } from 'discord.js';
import { askAi, AiRequestError, splitAnswer } from '../../services/aiAnswers.js';
import { buildBotKnowledge } from '../../services/aiCommandKnowledge.js';
import { getIdentityAnswer } from '../../services/aiIdentity.js';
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
    if (!await InteractionHelper.safeDefer(interaction)) return;
    if (!interaction.guild) return replyUserError(interaction, { type: ErrorTypes.PERMISSION, message: 'Use this command in a server.' });
    try {
      const question = interaction.options.getString('question', true);
      const identity = getIdentityAnswer(question, interaction.guild);
      const answer = identity?.text || await askAi({
        guildId: interaction.guildId, userId: interaction.user.id,
        question,
        botKnowledge: buildBotKnowledge(client, question, {
          prefix: guildConfig?.prefix || getCommandPrefix(), guildConfig, guild: interaction.guild
        })
      });
      const chunks = splitAnswer(answer);
      const payload = content => ({ content, allowedMentions: { parse: [] } });
      const first = payload(chunks[0]);
      if (identity) first.allowedMentions = identity.allowedMentions;
      if (!await InteractionHelper.safeEditReply(interaction, first)) return;
      for (const chunk of chunks.slice(1)) await interaction.followUp(payload(chunk));
      if (!interaction._isPrefixCommand) {
        const reply = await interaction.fetchReply().catch(() => null);
        await reactToAiMessage(reply);
      }
    } catch (error) {
      if (!(error instanceof AiRequestError)) throw error;
      return replyUserError(interaction, { type: ErrorTypes.USER_INPUT, message: error.message });
    }
  }
};
