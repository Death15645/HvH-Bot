import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getServerTagConfig, saveServerTagConfig, roleProblem, syncGuild } from '../../services/serverTagService.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';
import { isBotOwner } from '../../config/bot.js';

export default {
  data: new SlashCommandBuilder()
    .setName('servertag')
    .setDescription('Give a role to members who wear the server tag')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .setDMPermission(false)
    .addSubcommand(s => s.setName('setup').setDescription('Choose the role and log channel')
      .addRoleOption(o => o.setName('role').setDescription('Role for members wearing the tag').setRequired(true))
      .addChannelOption(o => o.setName('log_channel').setDescription('Where adds and removals are logged').setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
    .addSubcommand(s => s.setName('off').setDescription('Stop managing the tag role'))
    .addSubcommand(s => s.setName('status').setDescription('Show the server tag settings')),
  category: 'core',

  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const reply = content => InteractionHelper.safeEditReply(interaction, { content, allowedMentions: { parse: [] } });
    const { guild } = interaction;
    if (!guild) return reply('Use this in a server.');
    try {
      const action = interaction.options.getSubcommand();
      const config = await getServerTagConfig(client, guild.id);
      if (action === 'status') {
        return reply(config.enabled ? `Server tag role: <@&${config.roleId}>\nLog channel: <#${config.logChannelId}>` : 'The server tag role is off.');
      }
      if (action === 'off') {
        await saveServerTagConfig(client, guild.id, { ...config, enabled: false });
        return reply('Server tag role turned off. Members keep the roles they already have.');
      }
      const role = await interaction.options.getRole('role');
      const channel = await interaction.options.getChannel('log_channel');
      const problem = roleProblem(guild, role);
      if (problem) return reply(problem);
      const actor = await guild.members.fetch({ user: interaction.user.id, force: true });
      const commandAllowed = isCommandAccessAllowed(_config, actor, guild.id, interaction.commandName);
      if (actor.id !== guild.ownerId && !isBotOwner(actor.id) && ((!actor.permissions.has(PermissionFlagsBits.ManageRoles) && !commandAllowed) || role.position >= actor.roles.highest.position)) {
        return reply('You need Manage Roles, and the role must be below your highest role.');
      }
      if (!channel?.isTextBased?.() || !channel.permissionsFor(guild.members.me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
        return reply('Choose a log channel where I can view and send messages.');
      }
      await saveServerTagConfig(client, guild.id, { enabled: true, roleId: role.id, logChannelId: channel.id });
      await reply(`Done. Members wearing the server tag get <@&${role.id}>, logged in <#${channel.id}>. Checking current members now.`);
      void syncGuild(client, guild).catch(() => {});
    } catch (error) {
      return reply('Could not update the server tag settings: ' + error.message);
    }
  }
};
