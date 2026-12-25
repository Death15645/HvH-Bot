import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { getReactionRoleMessage, deleteReactionRoleMessage } from '../services/reactionRoleService.js';
import { formatLogLine } from '../utils/logging/logEmbeds.js';
import { buildAttachmentLogFiles, normalizeAttachments } from '../utils/logging/attachmentLogs.js';
import {
  normalizeEmbeds,
  embedLines,
  normalizeStickers,
  stickerLines,
  normalizeForwardSnapshots,
  forwardLines,
  customEmojiList,
  emojiLines,
  collectMediaForCopy,
  dedupeMedia,
} from '../utils/logging/mediaLogs.js';
import { truncate, userLabel } from '../utils/logging/detailHelpers.js';
import { getCachedMessageForLogs, deleteCachedMessageForLogs } from '../services/messageLogCache.js';

const MAX_LOGGED_MESSAGE_CONTENT_LENGTH = 1024;

export default {
  name: Events.MessageDelete,
  once: false,

  async execute(message) {
    try {
      if (!message.guild) return;

      try {
        const reactionRoleData = await getReactionRoleMessage(message.client, message.guild.id, message.id);
        if (reactionRoleData) {
          await deleteReactionRoleMessage(message.client, message.guild.id, message.id);
          logger.info(`Cleaned up reaction role database entry for manually deleted message ${message.id} in guild ${message.guild.id}`);

          try {
            await logEvent({
              client: message.client,
              guildId: message.guild.id,
              eventType: EVENT_TYPES.REACTION_ROLE_DELETE,
              data: {
                title: 'Reaction Role Removed',
                lines: [
                  formatLogLine('Channel', message.channel ? `${message.channel.name} ${message.channel.toString()}` : 'Unknown'),
                  formatLogLine('Message ID', `\`${message.id}\``),
                  formatLogLine('Cleanup', 'Database entry removed automatically'),
                ],
                quoted: true,
              }
            });
          } catch (logCleanupError) {
            logger.warn('Failed to log reaction role cleanup after manual message deletion:', logCleanupError);
          }
        }
      } catch (reactionRoleCleanupError) {
        logger.warn(`Failed to clean up reaction role data for deleted message ${message.id}:`, reactionRoleCleanupError);
      }

      if (message.author?.bot) return;

      const cached = getCachedMessageForLogs(message.guild.id, message.id);
      deleteCachedMessageForLogs(message.guild.id, message.id);

      const content = message.partial
        ? (cached?.content ?? message.content ?? '')
        : (message.content ?? cached?.content ?? '');

      const hasLiveAttachments = Boolean(message.attachments && message.attachments.size > 0);
      const attachments = normalizeAttachments(
        hasLiveAttachments ? message.attachments : (cached?.attachments || []),
      );

      const hasLiveStickers = Boolean(message.stickers && message.stickers.size > 0);
      const stickers = normalizeStickers(
        hasLiveStickers ? message.stickers : (cached?.stickers || []),
      );

      const hasLiveEmbeds = Boolean(message.embeds && message.embeds.length > 0);
      const embeds = normalizeEmbeds(
        hasLiveEmbeds ? message.embeds : (cached?.embeds || []),
      );

      const hasLiveSnapshots = Boolean(message.messageSnapshots && message.messageSnapshots.size > 0);
      const forwardSnapshots = normalizeForwardSnapshots(
        hasLiveSnapshots ? message.messageSnapshots : (cached?.forwardSnapshots || []),
      );

      const emojis = customEmojiList(content);

      const author = message.author
        || (cached?.authorId
          ? { id: cached.authorId, username: cached.authorTag || 'Unknown' }
          : null);

      const createdTimestamp = message.createdTimestamp || cached?.createdTimestamp || Date.now();
      const channelId = message.channelId ?? message.channel?.id ?? null;
      const metaLines = [
        formatLogLine('Channel', message.channel ? `${message.channel.name} ${message.channel.toString()}` : (channelId ? `<#${channelId}>` : 'Unknown')),
        formatLogLine('Message ID', `\`${message.id}\``),
        formatLogLine('Message author', author ? userLabel(author) : 'Unknown'),
        formatLogLine('Message created', `<t:${Math.floor(createdTimestamp / 1000)}:R>`),
      ];

      const copyList = dedupeMedia([
        ...attachments,
        ...collectMediaForCopy({ embeds, forwardSnapshots, content }),
      ]);

      const { files, lines: copyLines, imageRef } = await buildAttachmentLogFiles(copyList);

      if (attachments.length > 0) {
        metaLines.push(formatLogLine('Attachments', String(attachments.length)));
      }
      if (copyLines.length > 0) {
        metaLines.push(...copyLines);
      }
      if (stickers.length > 0) {
        metaLines.push(formatLogLine('Stickers', String(stickers.length)), ...stickerLines(stickers));
      }
      if (emojis.length > 0) {
        metaLines.push(formatLogLine('Emojis', String(emojis.length)), ...emojiLines(content));
      }
      if (embeds.length > 0) {
        metaLines.push(formatLogLine('Embeds / GIFs', String(embeds.length)), ...embedLines(embeds));
      }
      if (forwardSnapshots.length > 0) {
        metaLines.push(formatLogLine('Forwarded messages', String(forwardSnapshots.length)), ...forwardLines(forwardSnapshots));
      }

      const safeContent = content ? truncate(content, MAX_LOGGED_MESSAGE_CONTENT_LENGTH) : '';
      const hasMedia = copyList.length > 0 || stickers.length > 0 || embeds.length > 0
        || forwardSnapshots.length > 0 || emojis.length > 0;
      const body = safeContent || (hasMedia ? '*(no text)*' : '*(empty message)*');

      await logEvent({
        client: message.client,
        guildId: message.guild.id,
        eventType: EVENT_TYPES.MESSAGE_DELETE,
        attachments: files,
        data: {
          title: 'Message deleted',
          lines: metaLines,
          quoted: true,
          section: { title: 'Message', body },
          image: imageRef || undefined,
          userId: message.author?.id ?? cached?.authorId ?? undefined,
          channelId: channelId ?? undefined,
        }
      });

    } catch (error) {
      logger.error('Error in messageDelete event:', error);
    }
  }
};
