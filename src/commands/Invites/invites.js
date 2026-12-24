import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { getInviteStatsForUser } from '../../services/inviteTrackerService.js';

export default {
  data: new SlashCommandBuilder()
    .setName('invites')
    .setDescription('Show invites for a member')
    .addUserOption(o => o.setName('user').setDescription('Member to check (default: you)'))
    .setDMPermission(false),
  category: 'Invites',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const { guild } = interaction;
    if (!guild) {
      return replyUserError(interaction, { type: ErrorTypes.PERMISSION, message: 'Use this in a server.' });
    }

    const target = interaction.options.getUser('user') || interaction.user;
    const stats = await getInviteStatsForUser(client, guild.id, target.id);
    const bonus = stats.bonus > 0 ? `+${stats.bonus}` : String(stats.bonus);
    return InteractionHelper.safeEditReply(interaction, {
      content: `<@${target.id}> has **${stats.total}** invite${stats.total === 1 ? '' : 's'}.\nJoined: **${stats.joins}** · Left: **${stats.leaves}** · Bonus: **${bonus}**`,
      allowedMentions: { parse: [], users: [target.id], repliedUser: false },
    });
  },
};
