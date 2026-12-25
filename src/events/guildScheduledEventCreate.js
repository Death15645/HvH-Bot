import { Events, GuildScheduledEventStatus, GuildScheduledEventEntityType } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export function scheduledEventLines(scheduledEvent) {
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
  if (scheduledEvent.scheduledEndTimestamp) {
    lines.push(`**Ends:** <t:${Math.floor(scheduledEvent.scheduledEndTimestamp / 1000)}:F>`);
  }
  if (scheduledEvent.entityMetadata?.location) {
    lines.push(`**Location:** ${scheduledEvent.entityMetadata.location}`);
  }
  if (scheduledEvent.channelId) {
    lines.push(`**Channel:** <#${scheduledEvent.channelId}>`);
  }
  if (scheduledEvent.creatorId) {
    lines.push(`**Creator:** <@${scheduledEvent.creatorId}>`);
  }
  return lines;
}

export default {
  name: Events.GuildScheduledEventCreate,
  once: false,

  async execute(scheduledEvent, client) {
    try {
      const guildId = scheduledEvent.guild?.id ?? scheduledEvent.guildId;
      if (!guildId) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.EVENT_CREATE,
        data: {
          title: 'Server event created',
          lines: scheduledEventLines(scheduledEvent),
          quoted: true,
          userId: scheduledEvent.creatorId || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in guildScheduledEventCreate event:', error);
    }
  },
};
