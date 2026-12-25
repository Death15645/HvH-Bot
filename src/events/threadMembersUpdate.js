import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { userLabel } from '../utils/logging/detailHelpers.js';

function memberLabel(member) {
  const id = member?.user?.id ?? member?.userId ?? member?.id;
  if (member?.user) return userLabel(member.user);
  return id ? `<@${id}>` : 'Unknown user';
}

export default {
  name: Events.ThreadMembersUpdate,
  once: false,

  async execute(addedMembers, removedMembers, thread, client) {
    try {
      const guildId = thread?.guild?.id ?? thread?.guildId;
      if (!guildId) return;

      const added = addedMembers ? [...addedMembers.values()] : [];
      const removed = removedMembers ? [...removedMembers.values()] : [];
      if (added.length === 0 && removed.length === 0) return;

      const lines = [
        `**Thread:** ${thread.name} <#${thread.id}>`,
        `**Thread ID:** \`${thread.id}\``,
      ];
      if (added.length > 0) {
        lines.push(`**Added members:** ${added.map(memberLabel).join(', ')}`);
      }
      if (removed.length > 0) {
        lines.push(`**Removed members:** ${removed.map(memberLabel).join(', ')}`);
      }

      await logEvent({
        client,
        guildId,
        eventType: EVENT_TYPES.THREAD_MEMBERS_UPDATE,
        data: {
          title: 'Thread members updated',
          lines,
          quoted: true,
          channelId: thread.id,
        },
      });
    } catch (error) {
      logger.error('Error in threadMembersUpdate event:', error);
    }
  },
};
