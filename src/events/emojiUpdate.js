import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { diffFields, roleLabel } from '../utils/logging/detailHelpers.js';

function emojiRoleList(emoji) {
  const roles = emoji?.roles?.cache;
  if (!roles) return '*Everyone*';
  const list = [...roles.values()].map((role) => roleLabel(role));
  return list.length ? list.join(', ') : '*Everyone*';
}

export default {
  name: Events.GuildEmojiUpdate,
  once: false,

  async execute(oldEmoji, newEmoji, client) {
    try {
      if (!newEmoji.guild) return;

      const lines = diffFields(oldEmoji, newEmoji, [
        { label: 'Name', get: (emoji) => emoji.name },
        { label: 'Roles', get: (emoji) => emojiRoleList(emoji) },
      ]);

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId: newEmoji.guild.id,
        eventType: EVENT_TYPES.EMOJI_UPDATE,
        data: {
          title: 'Emoji updated',
          lines: [`**Emoji:** ${newEmoji.name} ${newEmoji}`, `**ID:** \`${newEmoji.id}\``, ...lines],
          quoted: true,
          thumbnail: newEmoji.imageURL?.() || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in emojiUpdate event:', error);
    }
  },
};
