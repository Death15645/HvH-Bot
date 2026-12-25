import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, diffFields } from '../utils/logging/detailHelpers.js';

function emojiLabel(sound) {
  return sound?.emoji ? String(sound.emoji) : '*(none)*';
}

export default {
  name: Events.GuildSoundboardSoundUpdate,
  once: false,

  async execute(oldSound, newSound, client) {
    try {
      const guildId = newSound?.guild?.id ?? newSound?.guildId;
      if (!guildId) return;

      const lines = diffFields(oldSound, newSound, [
        { label: 'Name', get: (sound) => sound.name },
        { label: 'Emoji', get: (sound) => emojiLabel(sound) },
        { label: 'Volume', get: (sound) => (sound.volume === undefined ? '*(none)*' : String(sound.volume)) },
        { label: 'Available', get: (sound) => boolLabel(sound.available) },
      ]);

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.SOUNDBOARD_UPDATE,
        data: {
          title: 'Soundboard sound updated',
          lines: [
            `**Sound:** ${newSound.name || 'Unknown'}`,
            `**Sound ID:** \`${newSound.soundId ?? newSound.id ?? 'Unknown'}\``,
            ...lines,
          ],
          quoted: true,
        },
      });
    } catch (error) {
      logger.error('Error in soundboardUpdate event:', error);
    }
  },
};
