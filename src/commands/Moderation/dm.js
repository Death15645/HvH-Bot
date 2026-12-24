import { isImage, attachEmbedImages } from '../../utils/messageImages.js';
import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { logEvent } from '../../utils/moderation.js';
import { getSubscribers } from '../../services/dmSubscriptions.js';
import { getGuildConfig } from '../../services/config/guildConfig.js';
import { isCommandRoleBlocked } from '../../services/commandRoleBlock.js';
import { logger } from '../../utils/logger.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
export default {
  data: new SlashCommandBuilder().setName('dm').setDescription('Send a DM or an opt-in announcement')
    .addStringOption(o => o.setName('message').setDescription('Text to send').setMaxLength(2000))
    .addUserOption(o => o.setName('user').setDescription('Recipient for a single DM'))
    .addStringOption(o => o.setName('audience').setDescription('Send to one user or opted-in members')
      .addChoices({ name: 'One user', value: 'user' }, { name: 'Opted-in members', value: 'subscribers' }))
    .addAttachmentOption(o => o.setName('thumbnail').setDescription('Small image in the embed corner'))
    .addAttachmentOption(o => o.setName('image').setDescription('Large image in the embed'))
    .addAttachmentOption(o => o.setName('file').setDescription('File to attach to a single DM'))
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers).setDMPermission(false),
  category: 'moderation',
  abuseProtection: { maxAttempts: 4, windowMs: 60000 },
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = (type, message) => replyUserError(interaction, { type, message });
    if (!interaction.guild || (!interaction.member?.permissions?.has(PermissionFlagsBits.ModerateMembers) && !isCommandAccessAllowed(_config, interaction.member, interaction.guildId, interaction.commandName)))
      return fail(ErrorTypes.PERMISSION, 'Moderate Members permission is required.');
    const message = interaction.options.getString('message')?.trim();
    const audience = interaction.options.getString('audience') || 'user';
    const user = interaction.options.getUser('user');
    const thumbnail = interaction.options.getAttachment?.('thumbnail');
    const image = interaction.options.getAttachment?.('image');
    const file = interaction.options.getAttachment?.('file');
    if ((thumbnail && !isImage(thumbnail)) || (image && !isImage(image)))
      return fail(ErrorTypes.VALIDATION, 'Choose a PNG, JPEG, GIF or WebP image.');
    if ((!message && !file && !thumbnail && !image) || message?.length > 2000) return fail(ErrorTypes.VALIDATION, 'Add text or an attachment.');
    if (audience === 'user') {
      if (!user || user.bot) return fail(ErrorTypes.VALIDATION, 'Choose a human user.');
      const embed = (message || thumbnail || image) ? new EmbedBuilder().setColor(interaction.guild.members.me?.roles?.highest?.color || 0x00bfff) : null;
      if (message) embed.setDescription(message);
      const files = attachEmbedImages(embed, thumbnail, image);
      if (file) files.push({ attachment: file.url, name: file.name || 'attachment' });
      await user.send({ ...(embed ? { embeds: [embed] } : {}), ...(files.length ? { files } : {}), allowedMentions: { parse: [] } }).catch(error => {
        if (error.code === 50007) throw new Error('This user has DMs disabled.');
        throw error;
      });
      await logEvent({ client, guild: interaction.guild, event: { action: 'DM Sent', target: user.id, executor: interaction.user.id } });
      return InteractionHelper.safeEditReply(interaction, { content: 'DM sent.' });
    }
    if (thumbnail || image || file) return fail(ErrorTypes.VALIDATION, 'Attachments are available for single-user DMs.');
    if (audience !== 'subscribers' || user) return fail(ErrorTypes.VALIDATION, 'For a broadcast, choose opted-in members and leave user empty.');
    if (!interaction.member.permissions.has(PermissionFlagsBits.Administrator) && !isCommandAccessAllowed(_config, interaction.member, interaction.guildId, interaction.commandName))
      return fail(ErrorTypes.PERMISSION, 'Administrator permission is required for broadcasts.');
    const ids = await getSubscribers(client, interaction.guildId);
    if (!ids.length) return InteractionHelper.safeEditReply(interaction, { content: 'No members have subscribed yet.' });
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('dm_broadcast_confirm').setLabel('Confirm broadcast').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('dm_broadcast_cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary)
    );
    const reply = await interaction.editReply({ content: 'Send this text to up to ' + ids.length + ' subscribed members?\n\n' + message, components: [row] });
    const click = await reply.awaitMessageComponent({ time: 60000, filter: i => i.user.id === interaction.user.id && ['dm_broadcast_confirm', 'dm_broadcast_cancel'].includes(i.customId) }).catch(() => null);
    if (!click) return interaction.editReply({ content: 'Broadcast expired.', components: [] });
    await click.deferUpdate();
    if (click.customId !== 'dm_broadcast_confirm') return interaction.editReply({ content: 'Broadcast cancelled.', components: [] });
    await interaction.editReply({ content: 'Broadcast started.', components: [] });
    let sent = 0, skipped = 0, failed = 0;
    const config = await getGuildConfig(client, interaction.guildId);
    for (const id of ids) {
      try {
        // Recheck consent immediately before sending.
        const { subscriptionKey } = await import('../../services/dmSubscriptions.js');
        if (!await client.db.get(subscriptionKey(interaction.guildId, id))) { skipped++; continue; }
        const member = await interaction.guild.members.fetch(id).catch(() => null);
        if (!member || member.user.bot || isCommandRoleBlocked(config, member, interaction.guildId)) { skipped++; continue; }
        await member.send({ content: message, allowedMentions: { parse: [] } });
        sent++;
      } catch { failed++; }
      await pause(1100);
    }
    await logEvent({ client, guild: interaction.guild, event: { action: 'DM Broadcast', target: 'subscribers', executor: interaction.user.id,
      reason: 'Sent ' + sent + ', skipped ' + skipped + ', failed ' + failed } }).catch(error => logger.warn(error.message));
    await interaction.editReply({ content: 'Broadcast finished. Sent: ' + sent + ', skipped: ' + skipped + ', failed: ' + failed + '.' }).catch(() => {});
  }
};
