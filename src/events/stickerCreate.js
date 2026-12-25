import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildStickerCreate,
  once: false,

  async execute(sticker, client) {
    try {
      const guildId = sticker.guild?.id ?? sticker.guildId;
      if (!guildId) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.STICKER_CREATE,
        data: {
          title: 'Sticker created',
          lines: [
            `**Sticker:** ${sticker.name}`,
            `**ID:** \`${sticker.id}\``,
            `**Description:** ${sticker.description || '*(none)*'}`,
            `**Tags:** ${sticker.tags || '*(none)*'}`,
            `**URL:** ${sticker.url || 'Unknown'}`,
          ],
          quoted: true,
          thumbnail: sticker.url || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in stickerCreate event:', error);
    }
  },
};
