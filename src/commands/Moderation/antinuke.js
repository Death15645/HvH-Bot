import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { ANTINUKE_RULES, getAntinukeConfig, saveAntinukeConfig, describeAntinuke } from '../../services/antinukeService.js';
import { isBotOwner } from '../../config/bot.js';

function ruleOptions(sub, name) {
  const { unit, label } = ANTINUKE_RULES[name];
  return sub.setDescription(`Limit how fast someone can ${label}`.slice(0, 100))
    .addIntegerOption(o => o.setName(unit).setDescription(`Number of ${unit} that triggers it`).setMinValue(1).setMaxValue(100))
    .addIntegerOption(o => o.setName('time').setDescription('Time in seconds').setMinValue(1).setMaxValue(3600))
    .addStringOption(o => o.setName('punishment').setDescription('What happens to the user').addChoices({ name: 'roles clear', value: 'roles-clear' }))
    .addBooleanOption(o => o.setName('enabled').setDescription('Turn this rule on or off'));
}

export default {
  data: new SlashCommandBuilder()
    .setName('antinuke')
    .setDescription('Protect the server from nuking (server owner only)')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
    .setDMPermission(false)
    .addSubcommand(s => s.setName('logs').setDescription('Choose the antinuke log channel')
      .addChannelOption(o => o.setName('channel').setDescription('Log channel').setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
    .addSubcommand(s => s.setName('bypass').setDescription('Let a user bypass antinuke')
      .addUserOption(o => o.setName('user').setDescription('User to trust').setRequired(true)))
    .addSubcommand(s => s.setName('bypass-remove').setDescription('Remove a user bypass')
      .addUserOption(o => o.setName('user').setDescription('User to remove').setRequired(true)))
    .addSubcommand(s => s.setName('status').setDescription('Show antinuke settings'))
    .addSubcommand(s => ruleOptions(s.setName('mute'), 'mute'))
    .addSubcommand(s => ruleOptions(s.setName('kick'), 'kick'))
    .addSubcommand(s => ruleOptions(s.setName('ban'), 'ban'))
    .addSubcommandGroup(g => g.setName('channel').setDescription('Channel protection')
      .addSubcommand(s => ruleOptions(s.setName('create'), 'channelCreate'))
      .addSubcommand(s => ruleOptions(s.setName('delete'), 'channelDelete')))
    .addSubcommandGroup(g => g.setName('roles').setDescription('Role protection')
      .addSubcommand(s => ruleOptions(s.setName('create'), 'roleCreate'))
      .addSubcommand(s => ruleOptions(s.setName('delete'), 'roleDelete'))),
  category: 'moderation',

  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const reply = content => InteractionHelper.safeEditReply(interaction, { content, allowedMentions: { parse: [] } });
    const { guild, options } = interaction;
    if (!guild) return reply('Use this in a server.');
    // Only the owner, so a rogue admin cannot switch protection off.
    if (interaction.user.id !== guild.ownerId && !isBotOwner(interaction.user.id)) return reply('Only the server owner can use antinuke.');
    try {
      const sub = options.getSubcommand();
      const group = options.getSubcommandGroup(false);
      const config = await getAntinukeConfig(client, guild.id);
      const save = () => saveAntinukeConfig(client, guild.id, config);
      const auditWarning = guild.members.me.permissions.has(PermissionFlagsBits.ViewAuditLog) ? ''
        : '\n⚠️ I am missing **View Audit Log**, so antinuke cannot see anything.';

      if (!group && sub === 'status') {
        return reply(`${describeAntinuke(config).join('\n')}\n\nLog channel: ${config.logChannelId ? `<#${config.logChannelId}>` : 'not set'}\nBypass: ${config.bypassUserIds.map(id => `<@${id}>`).join(', ') || 'none'}${auditWarning}`);
      }
      if (!group && sub === 'logs') {
        const channel = await options.getChannel('channel');
        if (!channel?.isTextBased?.() || !channel.permissionsFor(guild.members.me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
          return reply('Choose a text channel where I can view and send messages.');
        }
        config.logChannelId = channel.id;
        await save();
        return reply(`Antinuke logs will appear in <#${channel.id}>.${auditWarning}`);
      }
      if (!group && (sub === 'bypass' || sub === 'bypass-remove')) {
        const user = await options.getUser('user');
        if (!user) return reply('I could not find that user.');
        config.bypassUserIds = config.bypassUserIds.filter(id => id !== user.id);
        if (sub === 'bypass') config.bypassUserIds.push(user.id);
        await save();
        return reply(`<@${user.id}> ${sub === 'bypass' ? 'now bypasses' : 'no longer bypasses'} antinuke.`);
      }

      const name = group === 'channel' ? (sub === 'create' ? 'channelCreate' : 'channelDelete')
        : group === 'roles' ? (sub === 'create' ? 'roleCreate' : 'roleDelete') : sub;
      const spec = ANTINUKE_RULES[name];
      if (!spec) return reply('Unknown antinuke command.');
      const given = option => options.get(option) !== null && options.get(option) !== undefined;
      const rule = { ...config.rules[name] };
      if (given(spec.unit)) rule.limit = options.getInteger(spec.unit);
      if (given('time')) rule.seconds = options.getInteger('time');
      if (!rule.limit || !rule.seconds) return reply(`Set both \`${spec.unit}\` and \`time\`.`);
      rule.punishment = 'roles-clear';
      rule.enabled = given('enabled') ? options.getBoolean('enabled') : true;
      config.rules[name] = rule;
      await save();
      return reply(`${describeAntinuke(config)[Object.keys(ANTINUKE_RULES).indexOf(name)]}${config.logChannelId ? '' : '\nSet a log channel with /antinuke logs.'}${auditWarning}`);
    } catch (error) {
      return reply('Could not update antinuke: ' + error.message);
    }
  }
};
