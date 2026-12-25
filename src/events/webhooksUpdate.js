import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { channelLabel, channelTypeLabel } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.WebhooksUpdate,
  once: false,

  async execute(channel, client) {
    try {
      const guildId = channel?.guildId ?? channel?.guild?.id;
      if (!guildId) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.SERVER_WEBHOOK_UPDATE,
        data: {
          title: 'Webhooks updated',
          lines: [
            `**Channel:** ${channelLabel(channel)}`,
            `**Type:** ${channelTypeLabel(channel.type)}`,
            '**Change:** A webhook was created, edited or deleted in this channel.',
          ],
          quoted: true,
          channelId: channel.id,
        },
      });
    } catch (error) {
      logger.error('Error in webhooksUpdate event:', error);
    }
  },
};
