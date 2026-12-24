import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { getGuildConfig, updateGuildConfig } from '../../services/config/guildConfig.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';

export default {
  data: new SlashCommandBuilder().setName('commandroles').setDescription('Manage restricted command roles')
    .addSubcommand(s => s.setName('add').setDescription('Restrict commands for a role')
      .addRoleOption(o => o.setName('role').setDescription('Role to block').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('Unblock a role')
      .addRoleOption(o => o.setName('role').setDescription('Role to unblock').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('List blocked roles'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator).setDMPermission(false),
  category: 'core',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = message => replyUserError(interaction, { type: ErrorTypes.PERMISSION, message });
    if (!interaction.guild || (!interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) &&
        !isCommandAccessAllowed(_config, interaction.member, interaction.guildId, interaction.commandName)))
      return fail('Administrator permission is required.');
    const action = interaction.options.getSubcommand();
    const config = await getGuildConfig(client, interaction.guildId);
    const blocked = new Set(config.blockedCommandRoleIds || []);
    if (action === 'list') {
      return InteractionHelper.safeEditReply(interaction, { content: blocked.size ? [...blocked].map(id => '<@&' + id + '>').join(', ') : 'No roles are blocked.', allowedMentions: { parse: [] } });
    }
    const role = await interaction.options.getRole('role');
    if (!role) return fail('Choose a valid role.');
    if (action === 'add') {
      const own = Array.isArray(interaction.member.roles) ? interaction.member.roles.includes(role.id) : interaction.member.roles.cache.has(role.id);
      if (role.id === interaction.guildId || own) return fail('You cannot block @everyone or a role you hold. Keep an unblocked administrator for recovery.');
      blocked.add(role.id);
    } else if (action === 'remove') blocked.delete(role.id);
    else return fail('Unknown action.');
    await updateGuildConfig(client, interaction.guildId, { blockedCommandRoleIds: [...blocked] });
    return InteractionHelper.safeEditReply(interaction, { content: action === 'add' ? 'Role restricted. Members with another unrestricted role can still use commands.' : 'Role unblocked.' });
  }
};

