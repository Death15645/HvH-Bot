import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, diffFields } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.ThreadUpdate,
  once: false,

  async execute(oldThread, newThread, client) {
    try {
      if (!newThread?.guild?.id) return;

      const lines = diffFields(oldThread, newThread, [
        { label: 'Name', get: (thread) => thread.name },
        { label: 'Archived', get: (thread) => boolLabel(thread.archived) },
        { label: 'Locked', get: (thread) => boolLabel(thread.locked) },
        { label: 'Auto archive (minutes)', get: (thread) => String(thread.autoArchiveDuration ?? '*(none)*') },
        { label: 'Slowmode (seconds)', get: (thread) => String(thread.rateLimitPerUser ?? 0) },
        {
          label: 'Parent channel',
          get: (thread) => (thread.parentId ? `<#${thread.parentId}>` : null),
          format: (value) => value || '*(none)*',
        },
      ]);

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId: newThread.guild.id,
        eventType: EVENT_TYPES.THREAD_UPDATE,
        data: {
          title: 'Thread updated',
          lines: [
            `**Thread:** ${newThread.name} <#${newThread.id}>`,
            `**Thread ID:** \`${newThread.id}\``,
            ...lines,
          ],
          quoted: true,
          channelId: newThread.id,
        },
      });
    } catch (error) {
      logger.error('Error in threadUpdate event:', error);
    }
  },
};
