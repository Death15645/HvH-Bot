import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { getGuildConfig, updateGuildConfig } from '../../services/config/guildConfig.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';

export default {
  data: new SlashCommandBuilder().setName('airoles').setDescription('Manage roles allowed to use AI')
    .addSubcommand(s => s.setName('add').setDescription('Allow a role to use AI')
      .addRoleOption(o => o.setName('role').setDescription('Role to allow').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('Remove AI access from a role')
      .addRoleOption(o => o.setName('role').setDescription('Role to remove').setRequired(true)))
    .addSubcommand(s => s.setName('list').setDescription('List roles allowed to use AI'))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator).setDMPermission(false),
  category: 'core',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = message => replyUserError(interaction, { type: ErrorTypes.PERMISSION, message });
    if (!interaction.guild || !interaction.member?.permissions?.has(PermissionFlagsBits.Administrator))
      return fail('Administrator permission is required.');
    const action = interaction.options.getSubcommand();
    const config = await getGuildConfig(client, interaction.guildId);
    const roles = new Set(config.aiRoleIds || []);
    if (action === 'list') return InteractionHelper.safeEditReply(interaction, {
      content: roles.size ? 'AI access roles\n' + [...roles].map(id => '<@&' + id + '>').join(', ').slice(0, 1900) : 'No AI access roles are configured. AI is disabled.',
      allowedMentions: { parse: [] }
    });
    const role = interaction.options.getRole('role');
    if (!role || role.id === interaction.guildId) return fail('Choose a role other than @everyone.');
    if (action === 'add') roles.add(role.id);
    else if (action === 'remove') roles.delete(role.id);
    else return fail('Unknown action.');
    await updateGuildConfig(client, interaction.guildId, { aiRoleIds: [...roles] });
    const memoryOnly = client.db?.getConnectionType?.() === 'memory';
    return InteractionHelper.safeEditReply(interaction, {
      content: (action === 'add' ? 'Role allowed to use AI.' : 'Role removed from AI access.') +
        (memoryOnly ? ' ⚠️ Database is in memory mode. This setting will be lost on restart.' : ''),
      allowedMentions: { parse: [] }
    });
  }
};
