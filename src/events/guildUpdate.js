import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, diffFields } from '../utils/logging/detailHelpers.js';

function channelRef(id) {
  return id ? `<#${id}>` : '*(none)*';
}

function linkOrNone(url) {
  return url ? `[open](${url})` : '*(none)*';
}

export default {
  name: Events.GuildUpdate,
  once: false,

  async execute(oldGuild, newGuild, client) {
    try {
      if (!newGuild?.id) return;

      const lines = diffFields(oldGuild, newGuild, [
        { label: 'Name', get: (guild) => guild.name },
        { label: 'Description', get: (guild) => guild.description, format: (value) => value || '*(none)*' },
        { label: 'Owner', get: (guild) => `<@${guild.ownerId}>` },
        { label: 'Icon', get: (guild) => linkOrNone(guild.iconURL?.()) },
        { label: 'Banner', get: (guild) => linkOrNone(guild.bannerURL?.()) },
        { label: 'Verification level', get: (guild) => String(guild.verificationLevel) },
        { label: 'Default notifications', get: (guild) => String(guild.defaultMessageNotifications) },
        { label: 'Content filter', get: (guild) => String(guild.explicitContentFilter) },
        { label: 'AFK channel', get: (guild) => channelRef(guild.afkChannelId) },
        { label: 'AFK timeout', get: (guild) => `${guild.afkTimeout} seconds` },
        { label: 'System channel', get: (guild) => channelRef(guild.systemChannelId) },
        { label: 'Preferred locale', get: (guild) => String(guild.preferredLocale) },
        { label: 'Boost progress bar', get: (guild) => boolLabel(guild.premiumProgressBarEnabled) },
      ]);

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId: newGuild.id,
        eventType: EVENT_TYPES.SERVER_UPDATE,
        data: {
          title: 'Server updated',
          lines: [`**Server:** ${newGuild.name}`, ...lines],
          quoted: true,
          thumbnail: newGuild.iconURL?.({ dynamic: true }) || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in guildUpdate event:', error);
    }
  },
};
