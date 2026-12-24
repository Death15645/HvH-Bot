import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { isBotOwner } from '../../config/bot.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';
import { setInviteLogChannel } from '../../services/inviteTrackerService.js';

function canSetLogChannel(interaction, config, guild) {
  const member = interaction.member;
  const userId = interaction.user.id;
  if (userId === guild.ownerId || isBotOwner(userId)) return true;
  if (member?.permissions?.has?.(PermissionFlagsBits.Administrator) === true) return true;
  return isCommandAccessAllowed(config, member, guild.id, interaction.commandName);
}

export default {
  data: new SlashCommandBuilder()
    .setName('invitelogs')
    .setDescription('Set the channel for join and leave invite logs (admin or owner only)')
    .addChannelOption(o => o.setName('channel').setDescription('Channel for join and leave invite logs').setRequired(true)
      .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .setDMPermission(false),
  category: 'Invites',
  async execute(interaction, config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = message => replyUserError(interaction, { type: ErrorTypes.PERMISSION, message });
    const { guild } = interaction;
    if (!guild) return fail('Use this in a server.');

    if (!canSetLogChannel(interaction, config, guild)) {
      return fail('Only admins and the server owner can set the invite log channel.');
    }

    const channel = interaction.options.getChannel('channel');
    if (!channel) {
      return replyUserError(interaction, { type: ErrorTypes.USER_INPUT, message: 'Choose a text channel for invite logs.' });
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
  },
};
