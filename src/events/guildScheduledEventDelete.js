import { Events, GuildScheduledEventStatus, GuildScheduledEventEntityType } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildScheduledEventDelete,
  once: false,

  async execute(scheduledEvent, client) {
    try {
      const guildId = scheduledEvent.guild?.id ?? scheduledEvent.guildId;
      if (!guildId) return;

      const lines = [
        `**Event:** ${scheduledEvent.name}`,
        `**ID:** \`${scheduledEvent.id}\``,
        `**Status:** ${GuildScheduledEventStatus[scheduledEvent.status] ?? scheduledEvent.status ?? 'Unknown'}`,
        `**Type:** ${GuildScheduledEventEntityType[scheduledEvent.entityType] ?? scheduledEvent.entityType ?? 'Unknown'}`,
      ];
      if (scheduledEvent.description) lines.push(`**Description:** ${scheduledEvent.description}`);
      if (scheduledEvent.scheduledStartTimestamp) {
        lines.push(`**Starts:** <t:${Math.floor(scheduledEvent.scheduledStartTimestamp / 1000)}:F>`);
      }
      if (scheduledEvent.creatorId) lines.push(`**Creator:** <@${scheduledEvent.creatorId}>`);

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.EVENT_DELETE,
        data: {
          title: 'Server event deleted',
          lines,
          quoted: true,
          userId: scheduledEvent.creatorId || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in guildScheduledEventDelete event:', error);
    }
  },
};
