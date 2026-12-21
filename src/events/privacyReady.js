import { Events } from 'discord.js';
import { reconcileHiddenChannels } from '../services/emergencyChannelPrivacy.js';
import { logger } from '../utils/logger.js';
export default {
  name: Events.ClientReady, once: true,
  async execute(client) {
    for (const guild of client.guilds.cache.values()) {
      try { await reconcileHiddenChannels(guild, client); }
      catch (error) { logger.error('Could not reconcile hidden channels in ' + guild.id, error); }
    }
  }
};
