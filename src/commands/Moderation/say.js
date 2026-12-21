import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags, EmbedBuilder } from 'discord.js';
import { successEmbed } from '../../utils/embeds.js';
import { logEvent } from '../../utils/moderation.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';

const channelTypes = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

export default {
  data: new SlashCommandBuilder()
    .setName('say')
    .setDescription('Send a message as the bot')
    .addStringOption(option => option.setName('message').setDescription('Text to send').setRequired(true).setMaxLength(2000))
    .addStringOption(option => option.setName('format').setDescription('Message appearance').setRequired(false)
      .addChoices({ name: 'Normal text', value: 'normal' }, { name: 'Embed', value: 'embed' }))
    .addChannelOption(option => option.setName('channel').setDescription('Destination (defaults to this channel)')
      .addChannelTypes(...channelTypes).setRequired(false))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .setDMPermission(false),
  category: 'moderation',
  abuseProtection: { maxAttempts: 8, windowMs: 60000 },

  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = (type, message) => replyUserError(interaction, { type, message });
    if (!interaction.guild || !interaction.member?.permissions?.has(PermissionFlagsBits.ManageMessages)) {
      return fail(ErrorTypes.PERMISSION, 'You need Manage Messages to use this command.');
    }
    const message = interaction.options.getString('message')?.trim();
    const format = interaction.options.getString('format') || 'normal';
    const channel = interaction.options.getChannel('channel') || interaction.channel;
    if (!message || message.length > 2000 || !['normal', 'embed'].includes(format)) {
      return fail(ErrorTypes.VALIDATION, 'Enter a message of up to 2,000 characters and choose normal or embed.');
    }
    if (!channel || !channelTypes.includes(channel.type) || channel.guildId !== interaction.guildId) {
      return fail(ErrorTypes.VALIDATION, 'Choose a text or announcement channel in this server.');
    }
    const memberPerms = channel.permissionsFor(interaction.member);
    const botPerms = channel.permissionsFor(interaction.guild.members.me);
    const required = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
    if (!memberPerms?.has(required) || !memberPerms.has(PermissionFlagsBits.ManageMessages)) {
      return fail(ErrorTypes.PERMISSION, 'You need View Channel, Send Messages and Manage Messages in the destination.');
    }
    if (!botPerms?.has(required) || (format === 'embed' && !botPerms.has(PermissionFlagsBits.EmbedLinks))) {
      return fail(ErrorTypes.PERMISSION, 'I need View Channel and Send Messages there, plus Embed Links for embeds.');
    }
    const color = interaction.guild.members.me?.roles?.highest?.color || 0x00bfff;
    const payload = format === 'embed'
      ? { embeds: [new EmbedBuilder().setColor(color).setDescription(message)] }
      : { content: message };
    const sent = await channel.send({ ...payload, allowedMentions: { parse: [] } });
    await logEvent({ client, guild: interaction.guild, event: {
      action: 'Bot Message Sent',
      target: channel.id,
      executor: interaction.user.id,
      reason: 'Format: ' + format,
      metadata: { channelId: channel.id, messageId: sent.id, moderatorId: interaction.user.id }
    } }).catch(() => {});
    return InteractionHelper.safeEditReply(interaction, {
      embeds: [successEmbed('Message Sent', 'Posted in ' + channel + '. [Jump to message](' + sent.url + ')')]
    });
  }
};
