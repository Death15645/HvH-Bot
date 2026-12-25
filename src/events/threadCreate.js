import { Events, ChannelType } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.ThreadCreate,
  once: false,

  async execute(thread, newlyCreated, client) {
    try {
      if (!thread?.guild?.id) return;

      const lines = [
        `**Thread:** ${thread.name} <#${thread.id}>`,
        `**Thread ID:** \`${thread.id}\``,
        `**Type:** ${ChannelType[thread.type] ?? String(thread.type ?? 'Unknown')}`,
        `**Parent channel:** ${thread.parentId ? `<#${thread.parentId}>` : 'Unknown'}`,
      ];
      if (thread.ownerId) lines.push(`**Owner:** <@${thread.ownerId}>`);
      if (thread.memberCount !== undefined) lines.push(`**Members:** ${thread.memberCount}`);
      if (newlyCreated !== undefined) lines.push(`**Newly created:** ${newlyCreated ? 'Yes' : 'No'}`);

      await logEvent({
        client,
        guildId: thread.guild.id,
        eventType: EVENT_TYPES.THREAD_CREATE,
        data: {
          title: 'Thread created',
          lines,
          quoted: true,
          userId: thread.ownerId || undefined,
          channelId: thread.id,
        },
      });
    } catch (error) {
      logger.error('Error in threadCreate event:', error);
    }
  },
};
