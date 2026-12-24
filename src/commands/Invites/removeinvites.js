import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { adjustInvites } from '../../services/inviteTrackerService.js';
import { isInviteAdmin } from './addinv.js';

export default {
  data: new SlashCommandBuilder()
    .setName('removeinvites')
    .setDescription('Remove invites from a member (admin or owner only)')
    .addUserOption(o => o.setName('user').setDescription('Member to remove invites from').setRequired(true))
    .addIntegerOption(o => o.setName('amount').setDescription('Number of invites to remove').setRequired(true)
      .setMinValue(1).setMaxValue(1000000))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),
  category: 'Invites',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = (type, message) => replyUserError(interaction, { type, message });
    const { guild } = interaction;
    if (!guild) return fail(ErrorTypes.PERMISSION, 'Use this in a server.');
    if (!isInviteAdmin(interaction.member, guild, interaction.user.id)) {
      return fail(ErrorTypes.PERMISSION, 'Only admins and the server owner can remove invites.');
    }
    const target = interaction.options.getUser('user');
    const amount = interaction.options.getInteger('amount');
    if (!target) return fail(ErrorTypes.USER_INPUT, 'Choose a valid member.');
    if (!Number.isInteger(amount) || amount < 1) return fail(ErrorTypes.USER_INPUT, 'Enter a number of invites of 1 or more.');

    const stats = await adjustInvites(client, guild.id, target.id, -amount, target.username);
    return InteractionHelper.safeEditReply(interaction, {
      content: `Removed **${stats.removed}** invite${stats.removed === 1 ? '' : 's'} from <@${target.id}>. They now have **${stats.total}** invite${stats.total === 1 ? '' : 's'}.`,
      allowedMentions: { parse: [], users: [target.id], repliedUser: false },
    });
  },
};
