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

// Command and option names follow the server's own wording for each rule.
const COMMANDS = { 'discord-invites': 'invites', 'normal-links': 'links', spam: 'spam', mention: 'mentions', 'long-text': 'longtext', bannedwords: 'bannedwords', 'emoji-spam': 'emojispam', 'attachment-spam': 'attachmentspam' };
const LIMIT_OPTION = { spam: 'text', mentions: 'mention', longtext: 'total_words', emojispam: 'emoji', attachmentspam: 'attachment' };
const LIMIT_HELP = { spam: 'How many texts are allowed', mentions: 'How many mentions are allowed', longtext: 'Total words allowed in one text', emojispam: 'How many emojis are allowed', attachmentspam: 'How many attachments are allowed' };

function addRule(command, commandName, name) {
  const spec = AUTOMOD_RULES[name];
  return command.addSubcommand((sub) => {
    sub.setName(commandName).setDescription(`Set up the ${spec.label} rule`)
      .addBooleanOption((o) => o.setName('enabled').setDescription('Turn this rule on or off'));
    if (name === 'bannedwords') sub.addStringOption((o) => o.setName('words').setDescription('Words to ban, separated by commas').setMaxLength(1500));
    if (spec.unit) sub.addIntegerOption((o) => o.setName(LIMIT_OPTION[name]).setDescription(LIMIT_HELP[name]).setMinValue(1).setMaxValue(2000));
    if (spec.windowSeconds) sub.addIntegerOption((o) => o.setName('time').setDescription('Time in seconds').setMinValue(1).setMaxValue(60));
    const punishment = () => sub.addStringOption((o) => o.setName('punishment').setDescription('Mute, kick or ban')
      .addChoices({ name: 'mute', value: 'mute' }, { name: 'kick', value: 'kick' }, { name: 'ban', value: 'ban' }));
    const blockDelete = () => sub.addStringOption((o) => o.setName('block_delete').setDescription('Block or delete the text')
      .addChoices({ name: 'block', value: 'block' }, { name: 'delete', value: 'delete' }));
    // Same order as the server's list: punishment comes first only for the time-based rules.
    for (const add of spec.windowSeconds ? [punishment, blockDelete] : [blockDelete, punishment]) add();
    sub
      .addChannelOption((o) => o.setName('log_channel').setDescription('Log channel for this rule').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
      .addIntegerOption((o) => o.setName('mute_minutes').setDescription('Mute length in minutes').setMinValue(1).setMaxValue(40320));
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
  for (const [commandName, name] of Object.entries(COMMANDS)) addRule(command, commandName, name);
  return command
    .addSubcommand((sub) => sub.setName('word-remove').setDescription('Remove a banned word or phrase')
      .addStringOption((option) => option.setName('word').setDescription('Word or phrase to remove').setMaxLength(100).setRequired(true)))
    .addSubcommand((sub) => sub.setName('word-list').setDescription('List configured banned words'))
    .addSubcommand((sub) => sub.setName('bypass-role-add').setDescription('Let a role bypass all automod rules')
      .addRoleOption((option) => option.setName('role').setDescription('Role to bypass automod').setRequired(true)))
    .addSubcommand((sub) => sub.setName('bypass-role-remove').setDescription('Remove a role automod bypass')
      .addRoleOption((option) => option.setName('role').setDescription('Role to remove').setRequired(true)))
    .addSubcommand((sub) => sub.setName('bypass-channel-add').setDescription('Disable automod in a channel')
      .addChannelOption((option) => option.setName('channel').setDescription('Channel to bypass').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum).setRequired(true)))
    .addSubcommand((sub) => sub.setName('bypass-category-add').setDescription('Disable automod in every channel of a category')
      .addChannelOption((option) => option.setName('category').setDescription('Category to bypass').addChannelTypes(ChannelType.GuildCategory).setRequired(true)))
    .addSubcommand((sub) => sub.setName('bypass-category-remove').setDescription('Remove a category automod bypass')
      .addChannelOption((option) => option.setName('category').setDescription('Category to remove').addChannelTypes(ChannelType.GuildCategory).setRequired(true)))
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

      const name = COMMANDS[subcommand];
      if (name) {
        const rule = config.rules[name];
        const options = interaction.options;
        const given = (name) => options.get(name) !== null && options.get(name) !== undefined;
        const updates = {};
        if (given('enabled')) updates.enabled = options.getBoolean('enabled');
        for (const [option, field] of [['block_delete', 'mode'], ['punishment', 'punishment']]) if (given(option)) updates[field] = options.getString(option).toLowerCase();
        for (const [option, field] of [['mute_minutes', 'muteMinutes'], [LIMIT_OPTION[name], 'threshold'], ['time', 'windowSeconds']]) if (option && given(option)) updates[field] = options.getInteger(option);
        if (given('log_channel')) {
          const channel = await options.getChannel('log_channel');
          if (!channel?.isTextBased?.() || !channel.permissionsFor(interaction.guild.members.me)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) {
            return reply(interaction, warningEmbed('Log Channel', 'Choose a text channel where I can view and send messages.'));
          }
          updates.logChannelId = channel.id;
        }
        const added = name === 'bannedwords' && given('words')
          ? options.getString('words').split(',').map((word) => word.trim()).filter((word) => normalizeBannedWord(word) && word.length <= 100) : [];
        for (const word of added) {
          if (!config.words.some((existing) => normalizeBannedWord(existing) === normalizeBannedWord(word))) config.words.push(word);
        }
        if (config.words.length > 100) return reply(interaction, warningEmbed('Word List Full', 'The list can contain up to 100 words.'));
        if (!Object.keys(updates).length && !added.length) return reply(interaction, warningEmbed('No Changes', 'Set at least one option.'));
        if (updates.enabled && (updates.punishment || rule.punishment) === 'none') {
          return reply(interaction, warningEmbed('Choose A Punishment', 'Pick mute, kick or ban to turn this rule on.'));
        }
        Object.assign(rule, updates);
        const saved = await saveAutomodConfig(client, interaction.guild.id, config);
        const problems = await syncNativeRules(client, interaction.guild);
        const line = describeAutomodConfig({ rules: { [name]: saved.rules[name] } })[0];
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

      if (subcommand.startsWith('bypass-channel-') || subcommand.startsWith('bypass-category-')) {
        const channel = await interaction.options.getChannel(subcommand.startsWith('bypass-category-') ? 'category' : 'channel');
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
