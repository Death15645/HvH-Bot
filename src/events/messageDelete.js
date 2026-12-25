import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { getReactionRoleMessage, deleteReactionRoleMessage } from '../services/reactionRoleService.js';
import { formatLogLine } from '../utils/logging/logEmbeds.js';
import { buildAttachmentLogFiles } from '../utils/logging/attachmentLogs.js';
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
      const attachments = hasLiveAttachments ? message.attachments : (cached?.attachments || []);
      const liveStickers = message.stickers && message.stickers.size > 0
        ? [...message.stickers.values()]
        : (cached?.stickers || []);
      const stickerLines = liveStickers.map((sticker) => {
        const url = sticker.url ? ` — ${sticker.url}` : '';
        return `**Sticker:** ${sticker.name || sticker.id}${url}`;
      });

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

      const { files, lines: attachmentLines, imageRef, count } = await buildAttachmentLogFiles(attachments);

      const attachmentTotal = count;
      if (attachmentTotal > 0) {
        metaLines.push(formatLogLine('Attachments', String(attachmentTotal)));
      }
      metaLines.push(...attachmentLines, ...stickerLines);

      const safeContent = content ? truncate(content, MAX_LOGGED_MESSAGE_CONTENT_LENGTH) : '';
      const body = safeContent || (attachmentTotal > 0 ? '*(no text)*' : '*(empty message)*');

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
