import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { ruleSnapshotLines } from './automodRuleCreate.js';

export default {
  name: Events.AutoModerationRuleDelete,
  once: false,

  async execute(rule, client) {
    try {
      if (!rule.guild?.id) return;

      await logEvent({
        client,
        guildId: rule.guild.id,
        eventType: EVENT_TYPES.AUTOMOD_RULE_DELETE,
        data: {
          title: 'Discord AutoMod rule deleted',
          lines: ruleSnapshotLines(rule),
          quoted: true,
        },
      });
    } catch (error) {
      logger.error('Error in automodRuleDelete event:', error);
    }
  },
};
