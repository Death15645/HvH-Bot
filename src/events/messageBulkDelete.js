import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { formatLogLine } from '../utils/logging/logEmbeds.js';
import { truncate, userLabel } from '../utils/logging/detailHelpers.js';
import { getCachedMessageForLogs, deleteCachedMessageForLogs } from '../services/messageLogCache.js';

const MAX_LISTED_MESSAGES = 15;

export default {
  name: Events.MessageBulkDelete,
  once: false,

  async execute(messages, channel, client) {
    try {
      const guildId = channel?.guildId ?? channel?.guild?.id;
      if (!guildId) return;

      const list = [...messages.values()];
      const lines = [
        formatLogLine('Channel', channel ? `${channel.name ?? 'Unknown'} <#${channel.id}>` : 'Unknown'),
        formatLogLine('Messages deleted', String(list.length)),
      ];

      for (const message of list.slice(0, MAX_LISTED_MESSAGES)) {
        const cached = getCachedMessageForLogs(guildId, message.id);
        deleteCachedMessageForLogs(guildId, message.id);

        const author = message.author
          ? userLabel(message.author)
          : (cached?.authorId ? userLabel({ id: cached.authorId, username: cached.authorTag || 'Unknown' }) : 'Unknown');
        const content = message.content ?? cached?.content ?? '';
        const attachments = message.attachments?.size
          ? message.attachments.size
          : (cached?.attachments?.length || 0);
        const snippet = content ? truncate(content.replace(/\n/g, ' '), 120) : '*(no text)*';
        const fileNote = attachments > 0 ? ` (${attachments} file(s))` : '';
        lines.push(`**Message** \`${message.id}\` by ${author}: ${snippet}${fileNote}`);
      }

      if (list.length > MAX_LISTED_MESSAGES) {
        lines.push(`...and ${list.length - MAX_LISTED_MESSAGES} more message(s)`);
      }

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.MESSAGE_BULK_DELETE,
        data: {
          title: 'Messages bulk deleted',
          lines,
          quoted: true,
          channelId: channel.id,
        },
      });
    } catch (error) {
      logger.error('Error in messageBulkDelete event:', error);
    }
  },
};
