import { Events } from 'discord.js';
import { handleTagChange } from '../services/serverTagService.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { userLabel } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.UserUpdate,
  once: false,

  async execute(oldUser, newUser) {
    try {
      if (oldUser.bot) return;
      await handleTagChange(newUser);

      const usernameChanged = oldUser.username !== newUser.username;
      const discriminatorChanged = oldUser.discriminator !== newUser.discriminator;
      const globalNameChanged = oldUser.globalName !== newUser.globalName;
      const avatarChanged = oldUser.avatar !== newUser.avatar;

      if (!usernameChanged && !discriminatorChanged && !globalNameChanged && !avatarChanged) return;

      const lines = [`**User:** ${userLabel(newUser)}`, `**ID:** \`${newUser.id}\``];

      if (usernameChanged) {
        lines.push(`**Old username:** ${oldUser.username}`);
        lines.push(`**New username:** ${newUser.username}`);
      }
      if (discriminatorChanged) {
        lines.push(`**Old tag:** #${oldUser.discriminator}`);
        lines.push(`**New tag:** #${newUser.discriminator}`);
      }
      if (globalNameChanged) {
        lines.push(`**Old display name:** ${oldUser.globalName || '*(none)*'}`);
        lines.push(`**New display name:** ${newUser.globalName || '*(none)*'}`);
      }
      if (avatarChanged) {
        const oldAvatar = oldUser.displayAvatarURL?.() || '*(none)*';
        const newAvatar = newUser.displayAvatarURL?.() || '*(none)*';
        lines.push(`**Old avatar:** ${oldAvatar}`);
        lines.push(`**New avatar:** ${newAvatar}`);
      }

      const guilds = [...newUser.client.guilds.cache.values()];
      for (const guild of guilds) {
        if (!guild.members.cache.has(newUser.id)) continue;

        await logEvent({
          client: newUser.client,
          guildId: guild.id,
          eventType: EVENT_TYPES.USER_UPDATE,
          data: {
            title: 'User profile updated',
            lines,
            quoted: true,
            thumbnail: newUser.displayAvatarURL({ dynamic: true }),
            userId: newUser.id,
          }
        });
      }

      logger.debug(`Processed userUpdate for ${newUser.id} across ${guilds.length} guild(s)`);
    } catch (error) {
      logger.error('Error in userUpdate event:', error);
    }
  }
};
