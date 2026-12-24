import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } from 'discord.js';
import { getAutoHideConfig, updateAutoHideConfig } from '../../services/emergencyChannelPrivacy.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';

export default {
  data: new SlashCommandBuilder().setName('autohide').setDescription('Configure AutoHide for @everyone and @here pings')
    .addSubcommand(s => s.setName('enable').setDescription('Set the mass-ping count and time window')
      .addIntegerOption(o => o.setName('pings').setDescription('Mass-ping messages per sender to trigger').setRequired(true).setMinValue(1).setMaxValue(100))
      .addIntegerOption(o => o.setName('seconds').setDescription('Time window in seconds').setRequired(true).setMinValue(1).setMaxValue(3600))
      .addBooleanOption(o => o.setName('clear_roles').setDescription('Remove manageable roles from the sender permanently'))
      .addUserOption(o => o.setName('bypass').setDescription('User exempt from triggering AutoHide')))
    .addSubcommand(s => s.setName('disable').setDescription('Disarm AutoHide; use /unhide to restore channels'))
    .addSubcommand(s => s.setName('logs').setDescription('Choose the channel for AutoHide reports')
      .addChannelOption(o => o.setName('channel').setDescription('Report channel').setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
    .addSubcommand(s => s.setName('status').setDescription('Show AutoHide settings'))
    .addSubcommand(s => s.setName('bypass-add').setDescription('Exempt a user')
      .addUserOption(o => o.setName('user').setDescription('User to exempt').setRequired(true)))
    .addSubcommand(s => s.setName('bypass-remove').setDescription('Remove a user exemption')
      .addUserOption(o => o.setName('user').setDescription('User to remove').setRequired(true)))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator).setDMPermission(false),
  category: 'moderation',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const reply = content => InteractionHelper.safeEditReply(interaction, { content, allowedMentions: { parse: [] } });
    if (!interaction.guild || (!interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) && !isCommandAccessAllowed(_config, interaction.member, interaction.guildId, interaction.commandName)))
      return reply('Administrator permission is required.');
    try {
      const action = interaction.options.getSubcommand();
      const config = await getAutoHideConfig(client, interaction.guildId);
      const bypass = new Set(config.bypassUserIds || []);
      if (action === 'status') return reply('AutoHide: ' + (config.enabled ? 'armed' : 'disarmed') +
        '\nTrigger: ' + (config.massPingThreshold ?? 1) + ' @everyone/@here messages per sender in ' + (config.massPingSeconds ?? 10) + ' seconds.' +
        '\nReport channel: ' + (config.reportChannelId ? '<#' + config.reportChannelId + '>' : 'Not set (reports go to the owner by DM)') +
        '\nClear roles: ' + (config.clearRoles ? 'Enabled' : 'Disabled') +
        '\nBypass: ' + ([...bypass].map(id => '<@' + id + '>').join(', ') || 'None'));
      if (action === 'logs') {
        const channel = await interaction.options.getChannel('channel');
        if (!channel || channel.guildId !== interaction.guildId || !channel.isTextBased?.())
          return reply('Choose a text channel in this server.');
        if (!channel.permissionsFor(interaction.guild.members.me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]))
          return reply('I need View Channel and Send Messages in that channel.');
        await updateAutoHideConfig(client, interaction.guildId, { reportChannelId: channel.id });
        return reply('AutoHide reports will be posted in <#' + channel.id + '>.');
      }
      if (action === 'enable') {
        const user = interaction.options.getUser('bypass');
        if (user) bypass.add(user.id);
        await updateAutoHideConfig(client, interaction.guildId, {
          enabled: true, massPingThreshold: interaction.options.getInteger('pings'),
          massPingSeconds: interaction.options.getInteger('seconds'), bypassUserIds: [...bypass],
          clearRoles: interaction.options.getBoolean('clear_roles') ?? false
        });
        return reply('AutoHide armed. Only @everyone and @here pings count. /unhide restores channels and leaves AutoHide armed.');
      }
      if (action === 'disable') {
        await updateAutoHideConfig(client, interaction.guildId, { enabled: false });
        return reply('AutoHide disarmed. Use /unhide if channels are hidden.');
      }
      const user = interaction.options.getUser('user');
      if (!user) return reply('Choose a user.');
      if (action === 'bypass-add') bypass.add(user.id);
      else if (action === 'bypass-remove') bypass.delete(user.id);
      else return reply('Unknown action.');
      await updateAutoHideConfig(client, interaction.guildId, { bypassUserIds: [...bypass] });
      return reply(action === 'bypass-add' ? 'User exempted from AutoHide.' : 'User exemption removed.');
    } catch (error) { return reply('Could not update AutoHide: ' + error.message); }
  }
};
