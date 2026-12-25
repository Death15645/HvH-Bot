import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, roleLabel } from '../utils/logging/detailHelpers.js';

function emojiRoleList(emoji) {
  const roles = emoji?.roles?.cache;
  if (!roles) return '*Everyone*';
  const list = [...roles.values()].map((role) => roleLabel(role));
  return list.length ? list.join(', ') : '*Everyone*';
}

export default {
  name: Events.GuildEmojiDelete,
  once: false,

  async execute(emoji, client) {
    try {
      if (!emoji.guild) return;

      await logEvent({
        client,
        guildId: emoji.guild.id,
        eventType: EVENT_TYPES.EMOJI_DELETE,
        data: {
          title: 'Emoji deleted',
          lines: [
            `**Emoji:** ${emoji.name} ${emoji}`,
            `**ID:** \`${emoji.id}\``,
            `**Animated:** ${boolLabel(emoji.animated)}`,
            `**URL:** ${emoji.url || emoji.imageURL?.() || 'Unknown'}`,
            `**Roles:** ${emojiRoleList(emoji)}`,
          ],
          quoted: true,
          thumbnail: emoji.imageURL?.() || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in emojiDelete event:', error);
    }
  },
};
