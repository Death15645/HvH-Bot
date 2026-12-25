import { Events, AutoModerationRuleTriggerType, AutoModerationRuleEventType } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, diffFields } from '../utils/logging/detailHelpers.js';
import {
  ruleActionSummary,
  ruleExemptSummary,
  ruleSnapshotLines,
  ruleTriggerSummary,
} from './automodRuleCreate.js';

export default {
  name: Events.AutoModerationRuleUpdate,
  once: false,

  async execute(oldRule, newRule, client) {
    try {
      if (!newRule.guild?.id) return;

      let lines;
      if (!oldRule) {
        lines = ruleSnapshotLines(newRule);
      } else {
        lines = diffFields(oldRule, newRule, [
          { label: 'Name', get: (rule) => rule.name },
          { label: 'Enabled', get: (rule) => boolLabel(rule.enabled) },
          {
            label: 'Event',
            get: (rule) => AutoModerationRuleEventType[rule.eventType] ?? String(rule.eventType),
          },
          {
            label: 'Trigger',
            get: (rule) => AutoModerationRuleTriggerType[rule.triggerType] ?? String(rule.triggerType),
          },
          { label: 'Trigger details', get: (rule) => ruleTriggerSummary(rule) },
          { label: 'Actions', get: (rule) => ruleActionSummary(rule) },
          { label: 'Exempt', get: (rule) => ruleExemptSummary(rule) },
        ]);
      }

      if (lines.length === 0) return;

      await logEvent({
        client,
        guildId: newRule.guild.id,
        eventType: EVENT_TYPES.AUTOMOD_RULE_UPDATE,
        data: {
          title: 'Discord AutoMod rule updated',
          lines: oldRule
            ? [`**Rule:** ${newRule.name}`, `**Rule ID:** \`${newRule.id}\``, ...lines]
            : lines,
          quoted: true,
        },
      });
    } catch (error) {
      logger.error('Error in automodRuleUpdate event:', error);
    }
  },
};
