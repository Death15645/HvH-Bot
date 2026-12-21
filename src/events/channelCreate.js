import { Events } from 'discord.js';
import { protectNewChannel } from '../services/emergencyChannelPrivacy.js';
import { logger } from '../utils/logger.js';
export default {
  name: Events.ChannelCreate,
  async execute(channel, client) {
    try { await protectNewChannel(channel, client); }
    catch (error) { logger.error('Could not protect new channel ' + channel.id, error); }
  }
};
