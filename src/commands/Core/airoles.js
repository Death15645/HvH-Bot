import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { getGuildConfig, updateGuildConfig } from '../../services/config/guildConfig.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';

async function resolveRole(guild, input) {
  const value = String(input || '').trim();
  const id = value.match(/^<@&(\d{17,20})>$/)?.[1] || (/^\d{17,20}$/.test(value) ? value : null);
  if (id) {
    if (id === guild.id) return { error: 'Choose a role other than @everyone.' };
    let role;
    try { role = await guild.roles.fetch(id, { force: true }); }
    catch { return { error: 'Could not load that role from Discord. Please try again.' }; }
    return role ? { role } : { error: 'That role could not be found in this server. Copy its current role ID and try again.' };
  }
  if (!value) return { error: 'Choose a role or enter its role ID.' };
  const all = await guild.roles.fetch().catch(() => null);
  if (!all) return { error: 'Could not load server roles. Please try again.' };
  const name = value.replace(/^@/, '').toLowerCase();
  const matches = [...all.values()].filter(role => role.name.toLowerCase() === name);
  if (matches.length > 1) return { error: 'Multiple roles have that name. Use the role ID instead.' };
  return matches.length ? { role: matches[0] } : { error: 'Role not found. Use a role mention, name, or ID.' };
}

export default {
  data: new SlashCommandBuilder().setName('airoles').setDescription('Manage roles allowed to use AI')
    .addSubcommand(s => s.setName('add').setDescription('Allow a role to use AI')
      .addRoleOption(o => o.setName('role').setDescription('Role to allow'))
      .addStringOption(o => o.setName('role_id').setDescription('Role ID if the picker fails').setMinLength(17).setMaxLength(20)))
    .addSubcommand(s => s.setName('remove').setDescription('Remove AI access from a role')
      .addRoleOption(o => o.setName('role').setDescription('Role to remove'))
      .addStringOption(o => o.setName('role_id').setDescription('Role ID if the picker fails').setMinLength(17).setMaxLength(20)))
    .addSubcommand(s => s.setName('list').setDescription('List roles allowed to use AI'))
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
    const roles = new Set(config.aiRoleIds || []);
    if (action === 'list') return InteractionHelper.safeEditReply(interaction, {
      content: roles.size ? 'AI access roles\n' + [...roles].map(id => '<@&' + id + '>').join(', ').slice(0, 1900) : 'No AI access roles are configured. AI is disabled.',
      allowedMentions: { parse: [] }
    });
    const selected = interaction._isPrefixCommand ? null : interaction.options.getRole('role');
    const roleId = interaction._isPrefixCommand ? null : interaction.options.getString('role_id');
    if (selected && roleId) return replyUserError(interaction, {
      type: ErrorTypes.USER_INPUT, message: 'Choose either a role or a role ID.'
    });
    const input = interaction._isPrefixCommand ? interaction.options.getString('role') : selected?.id || roleId;
    const resolved = await resolveRole(interaction.guild, input);
    if (!resolved.role || resolved.role.id === interaction.guildId)
      return replyUserError(interaction, { type: ErrorTypes.USER_INPUT, message: resolved.error || 'Choose a role other than @everyone.' });
    const role = resolved.role;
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
