import { Events, ChannelType } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.ThreadDelete,
  once: false,

  async execute(thread, client) {
    try {
      const guildId = thread?.guild?.id ?? thread?.guildId;
      if (!guildId) return;

      const lines = [
        `**Thread:** ${thread.name} <#${thread.id}>`,
        `**Thread ID:** \`${thread.id}\``,
        `**Type:** ${ChannelType[thread.type] ?? String(thread.type ?? 'Unknown')}`,
        `**Parent channel:** ${thread.parentId ? `<#${thread.parentId}>` : 'Unknown'}`,
      ];
      if (thread.memberCount !== undefined) lines.push(`**Members:** ${thread.memberCount}`);

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.THREAD_DELETE,
        data: {
          title: 'Thread deleted',
          lines,
          quoted: true,
          channelId: thread.id,
        },
      });
    } catch (error) {
      logger.error('Error in threadDelete event:', error);
    }
  },
};
