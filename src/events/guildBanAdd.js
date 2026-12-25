import { Events, AuditLogEvent } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { userLabel } from '../utils/logging/detailHelpers.js';
import { findRecentAuditEntry, executorLabel, isBotExecutor } from '../utils/logging/auditLookup.js';

export default {
  name: Events.GuildBanAdd,
  once: false,

  async execute(ban, client) {
    try {
      const guild = ban.guild;
      if (!guild) return;

      const entry = await findRecentAuditEntry(guild, {
        type: AuditLogEvent.MemberBanAdd,
        targetId: ban.user.id,
        maxAgeMs: 15000,
      });

      // Bot commands write their own moderation log with a case ID.
      if (!entry || isBotExecutor(entry, client)) return;

      const lines = [
        `**User:** ${userLabel(ban.user)}`,
        `**Moderator:** ${executorLabel(entry)}`,
      ];
      const reason = ban.reason || entry.reason;
      if (reason) lines.push(`**Reason:** ${reason}`);

      await logEvent({
        client,
        guildId: guild.id,
        eventType: EVENT_TYPES.MODERATION_BAN,
        data: {
          title: 'Member banned',
          lines,
          quoted: true,
          thumbnail: ban.user.displayAvatarURL?.({ dynamic: true }) || undefined,
          userId: ban.user.id,
        },
      });
    } catch (error) {
      logger.error('Error in guildBanAdd event:', error);
    }
  },
};
