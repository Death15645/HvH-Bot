import { Events } from 'discord.js';
import { protectNewChannel } from '../services/emergencyChannelPrivacy.js';
import { logger } from '../utils/logger.js';
import { getAutomodConfig, syncNativeRules } from '../services/automodService.js';
export default {
  name: Events.ChannelCreate,
  async execute(channel, client) {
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
