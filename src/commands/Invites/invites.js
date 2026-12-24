import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { isBotOwner } from '../../config/bot.js';
import {
  getInviteStatsForUser,
  setInviteLogChannel,
} from '../../services/inviteTrackerService.js';

function isAdminOrOwner(member, guild, userId) {
  if (!member || !guild) return false;
  if (userId === guild.ownerId || isBotOwner(userId)) return true;
  return member.permissions?.has?.(PermissionFlagsBits.Administrator) === true;
}

export default {
  data: new SlashCommandBuilder()
    .setName('invites')
    .setDescription('Show invites for a member, or set the invite log channel')
    .addUserOption(o => o.setName('user').setDescription('Member to check (default: you)'))
    .addChannelOption(o => o.setName('channel').setDescription('Channel for join and leave invite logs (admin or owner only)')
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setDMPermission(false),
  category: 'Invites',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = message => replyUserError(interaction, { type: ErrorTypes.PERMISSION, message });
    const { guild } = interaction;
    if (!guild) return fail('Use this in a server.');

    const channel = interaction.options.getChannel('channel') || null;
    const chosenUser = interaction.options.getUser('user') || null;

    if (channel && chosenUser) {
      return replyUserError(interaction, {
        type: ErrorTypes.USER_INPUT,
        message: 'Choose either a user or a channel, not both.',
      });
    }

    if (channel) {
      if (!isAdminOrOwner(interaction.member, guild, interaction.user.id)) {
        return fail('Only admins and the server owner can set the invite log channel.');
      }
      const me = guild.members.me;
      const permissions = me ? channel.permissionsFor?.(me) : null;
      if (!channel.isTextBased?.() ||
          !permissions?.has?.([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
        return replyUserError(interaction, {
          type: ErrorTypes.USER_INPUT,
          message: 'Choose a text channel where I can view and send messages.',
        });
      }
      await setInviteLogChannel(client, guild.id, channel.id);
      return InteractionHelper.safeEditReply(interaction, {
        content: `Invite logs will be sent in <#${channel.id}>.`,
        allowedMentions: { parse: [] },
      });
    }

    const target = chosenUser || interaction.user;
    const stats = await getInviteStatsForUser(client, guild.id, target.id);
    const bonus = stats.bonus > 0 ? `+${stats.bonus}` : String(stats.bonus);
    return InteractionHelper.safeEditReply(interaction, {
      content: `<@${target.id}> has **${stats.total}** invite${stats.total === 1 ? '' : 's'}.\nJoined: **${stats.joins}** · Left: **${stats.leaves}** · Bonus: **${bonus}**`,
      allowedMentions: { parse: [], users: [target.id], repliedUser: false },
    });
  },
};
