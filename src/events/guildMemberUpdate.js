import { Events, AuditLogEvent } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { roleLabel, userLabel } from '../utils/logging/detailHelpers.js';
import { findRecentAuditEntry, executorLabel, isBotExecutor } from '../utils/logging/auditLookup.js';

export default {
  name: Events.GuildMemberUpdate,
  once: false,

  async execute(oldMember, newMember) {
    try {
      if (!newMember.guild) return;
      const user = newMember.user;

      if (oldMember.nickname !== newMember.nickname) {
        await logEvent({
          client: newMember.client,
          guildId: newMember.guild.id,
          eventType: EVENT_TYPES.MEMBER_NAME_CHANGE,
          data: {
            title: 'Nickname changed',
            lines: [
              `**User:** ${userLabel(user)}`,
              `**ID:** \`${user.id}\``,
              `**Before:** ${oldMember.nickname || '*(no nickname)*'}`,
              `**After:** ${newMember.nickname || '*(no nickname)*'}`,
            ],
            thumbnail: user.displayAvatarURL({ dynamic: true }),
            userId: user.id,
          }
        });
      }

      await logMemberRoles(oldMember, newMember);
      await logMemberTimeout(oldMember, newMember);

    } catch (error) {
      logger.error('Error in guildMemberUpdate event:', error);
    }
  }
};

async function logMemberRoles(oldMember, newMember) {
  const oldRoles = oldMember.roles?.cache;
  const newRoles = newMember.roles?.cache;
  if (!oldRoles || !newRoles) return;

  const guildId = newMember.guild.id;
  const user = newMember.user;

  const added = [...newRoles.values()].filter((role) => role.id !== guildId && !oldRoles.has(role.id));
  const removed = [...oldRoles.values()].filter((role) => role.id !== guildId && !newRoles.has(role.id));

  for (const role of added) {
    await logEvent({
      client: newMember.client,
      guildId,
      eventType: EVENT_TYPES.ROLE_MEMBER_ADD,
      data: {
        title: 'Role added to member',
        lines: [
          `**User:** ${userLabel(user)}`,
          `**ID:** \`${user.id}\``,
          `**Role:** ${roleLabel(role)}`,
        ],
        quoted: true,
        thumbnail: user.displayAvatarURL({ dynamic: true }),
        userId: user.id,
      },
    });
  }

  for (const role of removed) {
    await logEvent({
      client: newMember.client,
      guildId,
      eventType: EVENT_TYPES.ROLE_MEMBER_REMOVE,
      data: {
        title: 'Role removed from member',
        lines: [
          `**User:** ${userLabel(user)}`,
          `**ID:** \`${user.id}\``,
          `**Role:** ${roleLabel(role)}`,
        ],
        quoted: true,
        thumbnail: user.displayAvatarURL({ dynamic: true }),
        userId: user.id,
      },
    });
  }
}

async function logMemberTimeout(oldMember, newMember) {
  const oldUntil = oldMember.communicationDisabledUntilTimestamp ?? null;
  const newUntil = newMember.communicationDisabledUntilTimestamp ?? null;
  if (oldUntil === newUntil) return;

  const isNewTimeout = Boolean(newUntil && newUntil > Date.now());
  const wasTimedOut = Boolean(oldUntil && oldUntil > Date.now());
  if (!isNewTimeout && !wasTimedOut) return;

  const guild = newMember.guild;
  const user = newMember.user;
  const entry = await findRecentAuditEntry(guild, {
    type: AuditLogEvent.MemberUpdate,
    targetId: user.id,
    maxAgeMs: 15000,
    predicate: (auditEntry) => Array.isArray(auditEntry.changes)
      && auditEntry.changes.some((change) => change.key === 'communication_disabled_until'),
  });

  // Bot commands already write their own moderation log. Only log manual changes here.
  if (!entry || isBotExecutor(entry, newMember.client)) return;

  const lines = [
    `**User:** ${userLabel(user)}`,
    `**Moderator:** ${executorLabel(entry)}`,
  ];
  if (isNewTimeout) {
    lines.push(`**Until:** <t:${Math.floor(newUntil / 1000)}:F>`);
  }
  if (entry.reason) {
    lines.push(`**Reason:** ${entry.reason}`);
  }

  await logEvent({
    client: newMember.client,
    guildId: guild.id,
    eventType: isNewTimeout ? EVENT_TYPES.MODERATION_TIMEOUT : EVENT_TYPES.MODERATION_UNTIMEOUT,
    data: {
      title: isNewTimeout ? 'Member timed out' : 'Member timeout removed',
      lines,
      quoted: true,
      thumbnail: user.displayAvatarURL({ dynamic: true }),
      userId: user.id,
    },
  });
}
