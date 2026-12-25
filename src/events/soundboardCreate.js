import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, userLabel } from '../utils/logging/detailHelpers.js';

function soundLines(sound) {
  const lines = [
    `**Sound:** ${sound.name || 'Unknown'}`,
    `**Sound ID:** \`${sound.soundId ?? sound.id ?? 'Unknown'}\``,
  ];
  if (sound.emoji) lines.push(`**Emoji:** ${sound.emoji}`);
  if (sound.volume !== undefined && sound.volume !== null) lines.push(`**Volume:** ${sound.volume}`);
  if (sound.available !== undefined) lines.push(`**Available:** ${boolLabel(sound.available)}`);
  if (sound.user) lines.push(`**Creator:** ${userLabel(sound.user)}`);
  return lines;
}

export default {
  name: Events.GuildSoundboardSoundCreate,
  once: false,

  async execute(sound, client) {
    try {
      const guildId = sound?.guild?.id ?? sound?.guildId;
      if (!guildId) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.SOUNDBOARD_CREATE,
        data: {
          title: 'Soundboard sound created',
          lines: soundLines(sound),
          quoted: true,
          userId: sound.user?.id || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in soundboardCreate event:', error);
    }
  },
};

export { soundLines };
