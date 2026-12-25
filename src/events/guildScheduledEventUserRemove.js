import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { userLabel } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.GuildScheduledEventUserRemove,
  once: false,

  async execute(scheduledEvent, user, client) {
    try {
      const guildId = scheduledEvent.guild?.id ?? scheduledEvent.guildId;
      if (!guildId) return;

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.EVENT_USER_REMOVE,
        data: {
          title: 'User left server event',
          lines: [
            `**Event:** ${scheduledEvent.name}`,
            `**Event ID:** \`${scheduledEvent.id}\``,
            `**User:** ${userLabel(user)}`,
          ],
          quoted: true,
          userId: user?.id,
          thumbnail: user?.displayAvatarURL?.({ dynamic: true }) || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in guildScheduledEventUserRemove event:', error);
    }
  },
};
