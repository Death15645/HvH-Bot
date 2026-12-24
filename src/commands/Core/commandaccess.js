import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { getGuildConfig, updateGuildConfig } from '../../services/config/guildConfig.js';
import { isBotOwner } from '../../config/bot.js';
import { normalizeCommandName } from '../../services/commandRoleAccess.js';

function listRules(commandAccess) {
  const lines = [];
  for (const [command, rules] of Object.entries(commandAccess || {})) {
    for (const [roleId, action] of Object.entries(rules || {})) {
      lines.push(`\`/${command}\` → <@&${roleId}>: **${action}**`);
    }
  }
  return lines.length
    ? 'Command Access rules:\n' + lines.join('\n').slice(0, 1900)
    : 'No Command Access rules are set. Every role uses normal Discord permissions.';
}

export default {
  data: new SlashCommandBuilder()
    .setName('commandaccess')
    .setDescription('Allow or deny a command for a role (server owner only)')
    .addStringOption(o => o.setName('commands')
      .setDescription('Command or category name, or list, for example: gcreate, gend or Giveaway')
      .setMaxLength(500))
    .addRoleOption(o => o.setName('role').setDescription('Role to give or deny access'))
    .addStringOption(o => o.setName('access').setDescription('Allow, deny, or remove the rule')
      .addChoices(
        { name: 'Allow', value: 'allow' },
        { name: 'Deny', value: 'deny' },
        { name: 'Remove rule (normal permissions)', value: 'clear' },
      ))
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false),
  category: 'Core',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const reply = content => InteractionHelper.safeEditReply(interaction, {
      content,
      allowedMentions: { parse: [] },
    });
    const { guild } = interaction;
    if (!guild) return reply('Use this in a server.');
    if (interaction.user.id !== guild.ownerId && !isBotOwner(interaction.user.id)) {
      return reply('Only the server owner can use Command Access.');
    }

    const commandsRaw = interaction.options.getString('commands');
    const role = interaction.options.getRole('role');
    const action = interaction.options.getString('access');
    const config = await getGuildConfig(client, guild.id);
    const commandAccess = structuredClone(config.commandAccess || {});

    if (!commandsRaw && !role && !action) return reply(listRules(commandAccess));
    if (commandsRaw && !role && !action && commandsRaw.trim().toLowerCase() === 'list') {
      return reply(listRules(commandAccess));
    }
    if (!commandsRaw || !role || !action) {
      return reply('Use `/commandaccess commands:<command or list> role:<role> access:<allow or deny>`. Leave all options empty to see current rules.');
    }

    const tokens = [...new Set(
      String(commandsRaw).split(/[,\s]+/).map(normalizeCommandName).filter(Boolean),
    )];
    if (!tokens.length) return reply('Enter at least one command name.');
    const names = [];
    const unknown = [];
    for (const token of tokens) {
      if (client.commands.has(token)) {
        names.push(token);
        continue;
      }
      const inCategory = [...client.commands.values()]
        .filter(c => String(c.category || '').toLowerCase() === token);
      if (inCategory.length) {
        names.push(...inCategory.map(c => c.data.name));
        continue;
      }
      unknown.push(token);
    }
    if (unknown.length) {
      return reply('Unknown command' + (unknown.length > 1 ? 's' : '') + ': ' + unknown.map(n => '`' + n + '`').join(', '));
    }
    const uniqueNames = [...new Set(names)];

    for (const name of uniqueNames) {
      const rules = commandAccess[name] || (commandAccess[name] = {});
      if (action === 'clear') {
        delete rules[role.id];
        if (!Object.keys(rules).length) delete commandAccess[name];
      } else {
        rules[role.id] = action === 'allow' ? 'allow' : 'deny';
      }
    }

    await updateGuildConfig(client, guild.id, { commandAccess });
    const list = uniqueNames.map(name => '`/' + name + '`').join(', ');
    const roleMention = '<@&' + role.id + '>';
    const verb = action === 'allow' ? 'allowed' : action === 'deny' ? 'denied' : 'back to normal permissions';
    return reply(`${list} — ${roleMention} is ${verb}.`);
  },
};
