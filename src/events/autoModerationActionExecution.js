import { Events } from 'discord.js';
import { handleBlockedMessage } from '../services/automodService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.AutoModerationActionExecution,
  async execute(execution, client) {
    try { await handleBlockedMessage(execution, client); }
    catch (error) { logger.error('Automod block handling failed', error); }
  }
};
