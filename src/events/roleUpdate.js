import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, diffFields, roleLabel } from '../utils/logging/detailHelpers.js';

function permissionChanges(oldRole, newRole) {
  const oldPerms = new Set(oldRole.permissions?.toArray?.() || []);
  const newPerms = new Set(newRole.permissions?.toArray?.() || []);
  const added = [...newPerms].filter((perm) => !oldPerms.has(perm));
  const removed = [...oldPerms].filter((perm) => !newPerms.has(perm));
  const lines = [];
  if (added.length) lines.push(`**Permissions added:** ${added.join(', ')}`);
  if (removed.length) lines.push(`**Permissions removed:** ${removed.join(', ')}`);
  return lines;
}

export default {
  name: Events.GuildRoleUpdate,
  once: false,

  async execute(oldRole, newRole, client) {
    try {
      if (!newRole.guild) return;

      const lines = diffFields(oldRole, newRole, [
        { label: 'Name', get: (role) => role.name },
        { label: 'Color', get: (role) => role.hexColor },
        { label: 'Hoisted', get: (role) => boolLabel(role.hoist) },
        { label: 'Mentionable', get: (role) => boolLabel(role.mentionable) },
        { label: 'Position', get: (role) => String(role.position) },
      ]);

      lines.push(...permissionChanges(oldRole, newRole));

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId: newRole.guild.id,
        eventType: EVENT_TYPES.ROLE_UPDATE,
        data: {
          title: 'Role updated',
          lines: [`**Role:** ${roleLabel(newRole)}`, `**ID:** \`${newRole.id}\``, ...lines],
          quoted: true,
        },
      });
    } catch (error) {
      logger.error('Error in roleUpdate event:', error);
    }
  },
};
