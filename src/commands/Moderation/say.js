import { checkAutoHide } from '../../services/emergencyChannelPrivacy.js';
import { logger } from '../../utils/logger.js';
import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { successEmbed } from '../../utils/embeds.js';
import { logEvent } from '../../utils/moderation.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { isImage, attachEmbedImages, findDiscordInvite, buildInvitePreview } from '../../utils/messageImages.js';
import { isBotOwner } from '../../config/bot.js';

const channelTypes = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
export default {
  data: new SlashCommandBuilder().setName('say').setDescription('Send a message as the bot')
    .addStringOption(o => o.setName('message').setDescription('Text to send').setMaxLength(2000))
    .addStringOption(o => o.setName('format').setDescription('Message appearance')
      .addChoices({ name: 'Normal text', value: 'normal' }, { name: 'Embed', value: 'embed' }))
    .addChannelOption(o => o.setName('channel').setDescription('Destination channel').addChannelTypes(...channelTypes))
    .addAttachmentOption(o => o.setName('thumbnail').setDescription('Small image in the corner of an embed'))
    .addAttachmentOption(o => o.setName('image').setDescription('Image attachment'))
    .addAttachmentOption(o => o.setName('file').setDescription('File to attach to the message'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages).setDMPermission(false),
  category: 'moderation',
  abuseProtection: { maxAttempts: 8, windowMs: 60000 },
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = (type, message) => replyUserError(interaction, { type, message });
    if (!interaction.guild || (!interaction.member?.permissions?.has(PermissionFlagsBits.ManageMessages) && !isCommandAccessAllowed(_config, interaction.member, interaction.guildId, interaction.commandName)))
      return fail(ErrorTypes.PERMISSION, 'You need Manage Messages to use this command.');
    const message = interaction.options.getString('message')?.trim();
    const format = interaction.options.getString('format') || 'normal';
    const channel = await interaction.options.getChannel('channel') || interaction.channel;
    const thumbnail = interaction.options.getAttachment?.('thumbnail');
    const image = interaction.options.getAttachment?.('image');
    const file = interaction.options.getAttachment?.('file');
    if ((!message && !file && !image && !thumbnail) || message?.length > 2000 || !['normal', 'embed'].includes(format))
      return fail(ErrorTypes.VALIDATION, 'Add text or an attachment and select a valid format.');
    if ((thumbnail && !isImage(thumbnail)) || (image && !isImage(image)))
      return fail(ErrorTypes.VALIDATION, 'Choose a PNG, JPEG, GIF or WebP image.');
    if (thumbnail && format !== 'embed') return fail(ErrorTypes.VALIDATION, 'Choose embed format for a thumbnail.');
    if (!channel || !channelTypes.includes(channel.type) || channel.guildId !== interaction.guildId)
      return fail(ErrorTypes.VALIDATION, 'Choose a text or announcement channel in this server.');
    const memberPerms = channel.permissionsFor(interaction.member);
    const botPerms = channel.permissionsFor(interaction.guild.members.me);
    const required = [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages];
    if (!memberPerms?.has(required) || !memberPerms.has(PermissionFlagsBits.ManageMessages))
      return fail(ErrorTypes.PERMISSION, 'You need View Channel, Send Messages and Manage Messages in the destination.');
    // Only the bot owner can make the bot ping. Everyone else sends pings as plain text.
    const owner = isBotOwner(interaction.user.id);
    const canPing = owner && format === 'normal';
    const ping = canPing && /@(everyone|here)\b|<@&\d+>/.test(message || '');
    if (ping && (!memberPerms.has(PermissionFlagsBits.MentionEveryone) || !botPerms?.has(PermissionFlagsBits.MentionEveryone)))
      return fail(ErrorTypes.PERMISSION, 'You and the bot need Mention @everyone, @here, and All Roles in that channel.');
    const inviteCode = findDiscordInvite(message);
    if (!botPerms?.has(required) || ((format === 'embed' || inviteCode) && !botPerms.has(PermissionFlagsBits.EmbedLinks)) ||
        ((thumbnail || image || file) && !botPerms.has(PermissionFlagsBits.AttachFiles)))
      return fail(ErrorTypes.PERMISSION, 'I need permission to send messages, embeds and requested attachments there.');
    const color = interaction.guild.members.me?.roles?.highest?.color || 0x00bfff;
    const mainEmbed = format === 'embed' && (message || thumbnail || image) ? new EmbedBuilder().setColor(color) : null;
    if (mainEmbed && message) mainEmbed.setDescription(message);
    const payload = mainEmbed ? { embeds: [mainEmbed] } : (message ? { content: message } : {});
    const files = attachEmbedImages(mainEmbed, thumbnail, image);
    if (file) files.push({ attachment: file.url, name: file.name || 'attachment' });
    if (files.length) payload.files = files;
    const preview = inviteCode ? await buildInvitePreview(client, inviteCode) : null;
    if (preview) (payload.embeds ||= []).push(preview);
    if (preview) {
      payload.components = [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel('Join Server')
          .setURL('https://discord.gg/' + inviteCode)
      )];
    }
    const sent = await channel.send({ ...payload, allowedMentions: { parse: canPing ? ['everyone', 'users', 'roles'] : [] } });
    void checkAutoHide({ guild: interaction.guild, author: interaction.user, mentions: sent.mentions }, client)
      .catch(error => logger.error('AutoHide check for /say failed', error));
    await logEvent({ client, guild: interaction.guild, event: {
      action: 'Bot Message Sent', target: channel.id, executor: interaction.user.id,
      reason: 'Format: ' + format, metadata: { channelId: channel.id, messageId: sent.id }
    } }).catch(() => {});
    return InteractionHelper.safeEditReply(interaction, {
      embeds: [successEmbed('Message Sent', 'Posted in ' + channel + '. [Jump to message](' + sent.url + ')' +
        (inviteCode && !preview ? '\nThe invite could not be previewed.' : ''))]
    });
  }
};
