import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { channelLabel } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.ChannelPinsUpdate,
  once: false,

  async execute(channel, date, client) {
    try {
      const guildId = channel?.guildId ?? channel?.guild?.id;
      if (!guildId) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.CHANNEL_PINS_UPDATE,
        data: {
          title: 'Channel pins updated',
          lines: [
            `**Channel:** ${channelLabel(channel)}`,
            `**Time:** ${date ? `<t:${Math.floor(new Date(date).getTime() / 1000)}:F>` : 'Unknown'}`,
          ],
          quoted: true,
          channelId: channel.id,
        },
      });
    } catch (error) {
      logger.error('Error in channelPinsUpdate event:', error);
    }
  },
};
