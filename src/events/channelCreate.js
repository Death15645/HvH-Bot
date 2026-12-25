import { Events } from 'discord.js';
import { protectNewChannel } from '../services/emergencyChannelPrivacy.js';
import { logger } from '../utils/logger.js';
import { getAutomodConfig, syncNativeRules } from '../services/automodService.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { channelLabel, channelTypeLabel, formatValue } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.ChannelCreate,
  async execute(channel, client) {
    try {
      if (channel.guild && !channel.isThread?.()) {
        const lines = [
          `**Channel:** ${channelLabel(channel)}`,
          `**ID:** \`${channel.id}\``,
          `**Type:** ${channelTypeLabel(channel.type)}`,
          `**Category:** ${channel.parentId ? `<#${channel.parentId}>` : 'None'}`,
          `**Position:** ${formatValue(channel.rawPosition ?? channel.position)}`,
        ];
        await logEvent({
          client,
          guildId: channel.guild.id,
          eventType: EVENT_TYPES.CHANNEL_CREATE,
          data: {
            title: 'Channel created',
            lines,
            quoted: true,
            channelId: channel.id,
          },
        });
      }
    } catch (error) {
      logger.debug('Channel create log failed: ' + error.message);
    }

    try { await protectNewChannel(channel, client); }
    catch (error) { logger.error('Could not protect new channel ' + channel.id, error); }
    // A new ticket in a bypassed category must be exempt from blocking too.
    try {
      if (channel.parentId && (await getAutomodConfig(client, channel.guild.id)).bypassChannelIds.includes(channel.parentId)) {
        await syncNativeRules(client, channel.guild);
      }
    } catch (error) { logger.warn('Could not update automod bypass: ' + error.message); }
  }
};
