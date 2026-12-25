import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { soundLines } from './soundboardCreate.js';

export default {
  name: Events.GuildSoundboardSoundDelete,
  once: false,

  async execute(sound, client) {
    try {
      const guildId = sound?.guild?.id ?? sound?.guildId;
      if (!guildId) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.SOUNDBOARD_DELETE,
        data: {
          title: 'Soundboard sound deleted',
          lines: soundLines(sound),
          quoted: true,
        },
      });
    } catch (error) {
      logger.error('Error in soundboardDelete event:', error);
    }
  },
};
