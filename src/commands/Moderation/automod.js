import { SlashCommandBuilder, PermissionFlagsBits, ChannelType } from 'discord.js';
import { errorEmbed, infoEmbed, successEmbed, warningEmbed } from '../../utils/embeds.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import {
  AUTOMOD_RULES,
  describeAutomodConfig,
  getAutomodConfig,
  normalizeBannedWord,
  saveAutomodConfig,
  syncNativeRules,
} from '../../services/automodService.js';

function addRule(command, name, spec) {
  return command.addSubcommand((sub) => {
    sub.setName(name).setDescription(`Set up the ${spec.label.toLowerCase()} rule`)
      .addBooleanOption((o) => o.setName('enabled').setDescription('Turn this rule on or off'))
      .addStringOption((o) => o.setName('action').setDescription('What happens to the message')
        .addChoices({ name: 'Delete', value: 'delete' }, { name: 'Block', value: 'block' }))
      .addStringOption((o) => o.setName('punishment').setDescription('What happens to the member')
        .addChoices({ name: 'None', value: 'none' }, { name: 'Mute', value: 'mute' }, { name: 'Kick', value: 'kick' }, { name: 'Ban', value: 'ban' }))
      .addChannelOption((o) => o.setName('log').setDescription('Log channel for this rule').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
      .addIntegerOption((o) => o.setName('mute_minutes').setDescription('Mute length in minutes').setMinValue(1).setMaxValue(40320));
    if (spec.unit) sub.addIntegerOption((o) => o.setName('limit').setDescription(`Allowed ${spec.unit} before the rule triggers`).setMinValue(1).setMaxValue(2000));
    if (spec.windowSeconds) sub.addIntegerOption((o) => o.setName('seconds').setDescription('Time window in seconds').setMinValue(1).setMaxValue(60));
    return sub;
  });
}

function buildAutomodCommand() {
  const command = new SlashCommandBuilder()
    .setName('automod')
    .setDescription('Configure automatic moderation rules and bypasses')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setDMPermission(false)
    .addSubcommand((sub) => sub.setName('status').setDescription('Show automod rules and bypass settings'));
  for (const [name, spec] of Object.entries(AUTOMOD_RULES)) addRule(command, name, spec);
  return command
    .addSubcommand((sub) => sub.setName('word-add').setDescription('Add a banned word or phrase')
      .addStringOption((option) => option.setName('word').setDescription('Word or phrase to block').setMaxLength(100).setRequired(true)))
    .addSubcommand((sub) => sub.setName('word-remove').setDescription('Remove a banned word or phrase')
      .addStringOption((option) => option.setName('word').setDescription('Word or phrase to remove').setMaxLength(100).setRequired(true)))
    .addSubcommand((sub) => sub.setName('word-list').setDescription('List configured banned words'))
    .addSubcommand((sub) => sub.setName('bypass-role-add').setDescription('Let a role bypass all automod rules')
      .addRoleOption((option) => option.setName('role').setDescription('Role to bypass automod').setRequired(true)))
    .addSubcommand((sub) => sub.setName('bypass-role-remove').setDescription('Remove a role automod bypass')
      .addRoleOption((option) => option.setName('role').setDescription('Role to remove').setRequired(true)))
    .addSubcommand((sub) => sub.setName('bypass-channel-add').setDescription('Disable automod in a channel')
      .addChannelOption((option) => option.setName('channel').setDescription('Channel to bypass').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum).setRequired(true)))
    .addSubcommand((sub) => sub.setName('bypass-channel-remove').setDescription('Remove a channel automod bypass')
      .addChannelOption((option) => option.setName('channel').setDescription('Channel to remove').setRequired(true)));
}

async function reply(interaction, embed) {
  return InteractionHelper.safeReply(interaction, { embeds: [embed] });
}

export default {
  data: buildAutomodCommand(),
  category: 'moderation',

  async execute(interaction, _guildConfig, client) {
    if (!await InteractionHelper.safeDefer(interaction)) return;
    if (!interaction.guild) return reply(interaction, errorEmbed('Server Only', 'Automod can only be configured in a server.'));

    try {
      const config = await getAutomodConfig(client, interaction.guild.id);
      const subcommand = interaction.options.getSubcommand();

      if (subcommand === 'status') {
        const rules = describeAutomodConfig(config).join('\n');
        const bypassRoles = config.bypassRoleIds.length
          ? `${config.bypassRoleIds.slice(0, 20).map((id) => `<@&${id}>`).join(', ')}${config.bypassRoleIds.length > 20 ? `, +${config.bypassRoleIds.length - 20} more` : ''}`
          : 'None';
        const bypassChannels = config.bypassChannelIds.length
          ? `${config.bypassChannelIds.slice(0, 20).map((id) => `<#${id}>`).join(', ')}${config.bypassChannelIds.length > 20 ? `, +${config.bypassChannelIds.length - 20} more` : ''}`
          : 'None';
        return reply(interaction, infoEmbed('Automod Status', `${rules}\n\n**Bypass roles:** ${bypassRoles}\n**Bypass channels:** ${bypassChannels}\n**Banned words:** ${config.words.length}`));
      }

      if (AUTOMOD_RULES[subcommand]) {
        const rule = config.rules[subcommand];
        const options = interaction.options;
        const given = (name) => options.get(name) !== null && options.get(name) !== undefined;
        const updates = {};
        if (given('enabled')) updates.enabled = options.getBoolean('enabled');
        for (const [option, field] of [['action', 'mode'], ['punishment', 'punishment']]) if (given(option)) updates[field] = options.getString(option).toLowerCase();
        for (const [option, field] of [['mute_minutes', 'muteMinutes'], ['limit', 'threshold'], ['seconds', 'windowSeconds']]) if (given(option)) updates[field] = options.getInteger(option);
        if (given('log')) {
          const channel = await options.getChannel('log');
          if (!channel?.isTextBased?.() || !channel.permissionsFor(interaction.guild.members.me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
            return reply(interaction, warningEmbed('Log Channel', 'Choose a text channel where I can view and send messages.'));
          }
          updates.logChannelId = channel.id;
        }
        if (!Object.keys(updates).length) return reply(interaction, warningEmbed('No Changes', 'Set at least one option.'));
        Object.assign(rule, updates);
        const saved = await saveAutomodConfig(client, interaction.guild.id, config);
        const problems = await syncNativeRules(client, interaction.guild);
        const line = describeAutomodConfig({ rules: { [subcommand]: saved.rules[subcommand] } })[0];
        return reply(interaction, problems.length
          ? warningEmbed('Saved With A Problem', `${line}\n\n${problems.join('\n')}`)
          : successEmbed('Automod Rule Updated', line));
      }

      if (subcommand === 'word-add' || subcommand === 'word-remove') {
        const word = interaction.options.getString('word').trim();
        const normalized = normalizeBannedWord(word);
        if (!normalized) return reply(interaction, warningEmbed('Invalid Word', 'Enter at least one letter or number.'));
        if (subcommand === 'word-add') {
          if (config.words.some((existing) => normalizeBannedWord(existing) === normalized)) {
            return reply(interaction, warningEmbed('Already Added', 'That word or phrase is already on the banned list.'));
          }
          if (config.words.length >= 100) return reply(interaction, warningEmbed('Word List Full', 'The list can contain up to 100 entries.'));
          config.words.push(word);
        } else {
          const previousLength = config.words.length;
          config.words = config.words.filter((existing) => normalizeBannedWord(existing) !== normalized);
          if (config.words.length === previousLength) return reply(interaction, warningEmbed('Not Found', 'That word or phrase is not on the list.'));
        }
        await saveAutomodConfig(client, interaction.guild.id, config);
        await syncNativeRules(client, interaction.guild);
        return reply(interaction, successEmbed(subcommand === 'word-add' ? 'Banned Word Added' : 'Banned Word Removed', `The list now contains ${config.words.length} entry(s).`));
      }

      if (subcommand === 'word-list') {
        const words = config.words.length ? config.words.map((word) => `• ${word}`).join('\n') : 'No words configured.';
        return reply(interaction, infoEmbed('Banned Words', words.slice(0, 4000)));
      }

      if (subcommand.startsWith('bypass-role-')) {
        const role = await interaction.options.getRole('role');
        if (!role) return reply(interaction, warningEmbed('Role Not Found', 'I could not find that server role.'));
        const adding = subcommand.endsWith('add');
        const hasRole = config.bypassRoleIds.includes(role.id);
        if (adding && hasRole) return reply(interaction, warningEmbed('Already Bypassed', `${role} already bypasses automod.`));
        if (!adding && !hasRole) return reply(interaction, warningEmbed('Not Bypassed', `${role} is not on the bypass list.`));
        config.bypassRoleIds = adding
          ? [...config.bypassRoleIds, role.id]
          : config.bypassRoleIds.filter((id) => id !== role.id);
        await saveAutomodConfig(client, interaction.guild.id, config);
        await syncNativeRules(client, interaction.guild);
        return reply(interaction, successEmbed(adding ? 'Role Bypass Added' : 'Role Bypass Removed', `${role} ${adding ? 'will bypass' : 'no longer bypasses'} automod.`));
      }

      if (subcommand.startsWith('bypass-channel-')) {
        const channel = await interaction.options.getChannel('channel');
        if (!channel) return reply(interaction, warningEmbed('Channel Not Found', 'I could not find that server channel.'));
        const adding = subcommand.endsWith('add');
        const hasChannel = config.bypassChannelIds.includes(channel.id);
        if (adding && hasChannel) return reply(interaction, warningEmbed('Already Bypassed', `${channel} already bypasses automod.`));
        if (!adding && !hasChannel) return reply(interaction, warningEmbed('Not Bypassed', `${channel} is not on the bypass list.`));
        config.bypassChannelIds = adding
          ? [...config.bypassChannelIds, channel.id]
          : config.bypassChannelIds.filter((id) => id !== channel.id);
        await saveAutomodConfig(client, interaction.guild.id, config);
        await syncNativeRules(client, interaction.guild);
        return reply(interaction, successEmbed(adding ? 'Channel Bypass Added' : 'Channel Bypass Removed', `${channel} ${adding ? 'will bypass' : 'no longer bypasses'} automod.`));
      }

      return reply(interaction, warningEmbed('Unknown Automod Action', 'Choose a valid automod subcommand.'));
    } catch (error) {
      return reply(interaction, errorEmbed('Automod Error', error.message));
    }
  },
};
