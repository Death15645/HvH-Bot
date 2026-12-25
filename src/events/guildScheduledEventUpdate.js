import { Events, GuildScheduledEventStatus, GuildScheduledEventEntityType } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { diffFields } from '../utils/logging/detailHelpers.js';

function statusLabel(value) {
  return GuildScheduledEventStatus[value] ?? value ?? 'Unknown';
}

function typeLabel(value) {
  return GuildScheduledEventEntityType[value] ?? value ?? 'Unknown';
}

function timeLabel(value) {
  return value ? `<t:${Math.floor(value / 1000)}:F>` : '*(none)*';
}

export default {
  name: Events.GuildScheduledEventUpdate,
  once: false,

  async execute(oldEvent, newEvent, client) {
    try {
      const guildId = newEvent.guild?.id ?? newEvent.guildId;
      if (!guildId) return;

      const lines = diffFields(oldEvent, newEvent, [
        { label: 'Name', get: (item) => item.name },
        { label: 'Description', get: (item) => item.description, format: (value) => value || '*(none)*' },
        { label: 'Status', get: (item) => statusLabel(item.status) },
        { label: 'Type', get: (item) => typeLabel(item.entityType) },
        { label: 'Starts', get: (item) => timeLabel(item.scheduledStartTimestamp) },
        { label: 'Ends', get: (item) => timeLabel(item.scheduledEndTimestamp) },
        { label: 'Location', get: (item) => item.entityMetadata?.location, format: (value) => value || '*(none)*' },
        { label: 'Channel', get: (item) => (item.channelId ? `<#${item.channelId}>` : null), format: (value) => value || '*(none)*' },
      ]);

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.EVENT_UPDATE,
        data: {
          title: 'Server event updated',
          lines: [`**Event:** ${newEvent.name}`, `**ID:** \`${newEvent.id}\``, ...lines],
          quoted: true,
          userId: newEvent.creatorId || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in guildScheduledEventUpdate event:', error);
    }
  },
};
