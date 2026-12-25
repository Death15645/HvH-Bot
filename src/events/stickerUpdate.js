import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { diffFields } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.GuildStickerUpdate,
  once: false,

  async execute(oldSticker, newSticker, client) {
    try {
      const guildId = newSticker.guild?.id ?? newSticker.guildId;
      if (!guildId) return;

      const lines = diffFields(oldSticker, newSticker, [
        { label: 'Name', get: (sticker) => sticker.name },
        { label: 'Description', get: (sticker) => sticker.description, format: (value) => value || '*(none)*' },
        { label: 'Tags', get: (sticker) => sticker.tags, format: (value) => value || '*(none)*' },
      ]);

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.STICKER_UPDATE,
        data: {
          title: 'Sticker updated',
          lines: [`**Sticker:** ${newSticker.name}`, `**ID:** \`${newSticker.id}\``, ...lines],
          quoted: true,
          thumbnail: newSticker.url || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in stickerUpdate event:', error);
    }
  },
};
