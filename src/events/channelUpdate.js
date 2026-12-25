import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import {
  boolLabel,
  channelLabel,
  channelTypeLabel,
  diffFields,
  permissionOverwriteSummary,
} from '../utils/logging/detailHelpers.js';

export default {
  name: Events.ChannelUpdate,
  once: false,

  async execute(oldChannel, newChannel, client) {
    try {
      if (!newChannel.guild || newChannel.isThread?.()) return;

      const lines = diffFields(oldChannel, newChannel, [
        { label: 'Name', get: (channel) => channel.name },
        { label: 'Type', get: (channel) => channelTypeLabel(channel.type) },
        { label: 'Category', get: (channel) => (channel.parentId ? `<#${channel.parentId}>` : null), format: (value) => value || '*(none)*' },
        { label: 'Topic', get: (channel) => channel.topic, format: (value) => value || '*(none)*' },
        { label: 'NSFW', get: (channel) => channel.nsfw, format: (value) => (value === undefined ? '*(none)*' : boolLabel(value)) },
        { label: 'Slowmode (seconds)', get: (channel) => channel.rateLimitPerUser, format: (value) => (value === undefined ? '*(none)*' : String(value)) },
        { label: 'Bitrate', get: (channel) => channel.bitrate, format: (value) => (value === undefined ? '*(none)*' : String(value)) },
        { label: 'User limit', get: (channel) => channel.userLimit, format: (value) => (value === undefined ? '*(none)*' : String(value)) },
        { label: 'Position', get: (channel) => channel.rawPosition ?? channel.position, format: (value) => (value === undefined ? '*(none)*' : String(value)) },
        { label: 'Permission overwrites', get: (channel) => permissionOverwriteSummary(channel) },
        { label: 'Default auto archive', get: (channel) => channel.defaultAutoArchiveDuration, format: (value) => (value === undefined ? '*(none)*' : String(value)) },
      ]);

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId: newChannel.guild.id,
        eventType: EVENT_TYPES.CHANNEL_UPDATE,
        data: {
          title: 'Channel updated',
          lines: [`**Channel:** ${channelLabel(newChannel)}`, ...lines],
          quoted: true,
          channelId: newChannel.id,
        },
      });
    } catch (error) {
      logger.error('Error in channelUpdate event:', error);
    }
  },
};
