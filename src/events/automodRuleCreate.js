import { Events, AutoModerationRuleTriggerType, AutoModerationRuleEventType } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { boolLabel, roleLabel } from '../utils/logging/detailHelpers.js';

const TRIGGER_LABELS = {
  1: 'Keyword',
  2: 'Spam',
  3: 'Keyword preset',
  4: 'Mention spam',
  5: 'Member profile',
};

const EVENT_LABELS = {
  1: 'Message sent',
  2: 'Member updated',
};

export function ruleTriggerSummary(rule) {
  const meta = rule?.triggerMetadata || {};
  const parts = [];
  if (meta.keywordFilter?.length) parts.push(`Keywords: ${meta.keywordFilter.join(', ')}`);
  if (meta.regexPatterns?.length) parts.push(`Regex: ${meta.regexPatterns.join(', ')}`);
  if (meta.presets?.length) parts.push(`Presets: ${meta.presets.join(', ')}`);
  if (meta.allowList?.length) parts.push(`Allow list: ${meta.allowList.join(', ')}`);
  if (meta.mentionTotalLimit !== undefined && meta.mentionTotalLimit !== null) {
    parts.push(`Mention limit: ${meta.mentionTotalLimit}`);
  }
  if (meta.mentionRaidProtectionEnabled) parts.push('Mention raid protection: ON');
  return parts.join(' • ') || '*(none)*';
}

export function ruleActionSummary(rule) {
  const actions = rule?.actions || [];
  if (!actions.length) return '*(none)*';
  return actions.map((action) => {
    switch (action.type) {
      case 1:
        return 'Block message';
      case 2:
        return `Send alert to ${action.metadata?.channelId ? `<#${action.metadata.channelId}>` : 'a channel'}`;
      case 3:
        return `Timeout for ${action.metadata?.durationSeconds ?? '?'} second(s)`;
      case 4:
        return 'Block member interaction';
      default:
        return `Action type ${action.type}`;
    }
  }).join(' • ');
}

export function ruleExemptSummary(rule) {
  const roles = rule?.exemptRoles ? [...rule.exemptRoles.values()].map((role) => roleLabel(role)) : [];
  const channels = rule?.exemptChannels ? [...rule.exemptChannels.values()].map((channel) => `<#${channel.id}>`) : [];
  const parts = [];
  if (roles.length) parts.push(`Roles: ${roles.join(', ')}`);
  if (channels.length) parts.push(`Channels: ${channels.join(', ')}`);
  return parts.join(' • ') || '*(none)*';
}

export function ruleSnapshotLines(rule) {
  return [
    `**Rule:** ${rule.name}`,
    `**Rule ID:** \`${rule.id}\``,
    `**Enabled:** ${boolLabel(rule.enabled)}`,
    `**Event:** ${EVENT_LABELS[rule.eventType] ?? AutoModerationRuleEventType[rule.eventType] ?? String(rule.eventType)}`,
    `**Trigger:** ${TRIGGER_LABELS[rule.triggerType] ?? AutoModerationRuleTriggerType[rule.triggerType] ?? String(rule.triggerType)}`,
    `**Trigger details:** ${ruleTriggerSummary(rule)}`,
    `**Actions:** ${ruleActionSummary(rule)}`,
    `**Exempt:** ${ruleExemptSummary(rule)}`,
    `**Created by:** ${rule.creatorId ? `<@${rule.creatorId}>` : 'Unknown'}`,
  ];
}

export default {
  name: Events.AutoModerationRuleCreate,
  once: false,

  async execute(rule, client) {
    try {
      if (!rule.guild?.id) return;

      await logEvent({
        client,
        guildId: rule.guild.id,
        eventType: EVENT_TYPES.AUTOMOD_RULE_CREATE,
        data: {
          title: 'Discord AutoMod rule created',
          lines: ruleSnapshotLines(rule),
          quoted: true,
          userId: rule.creatorId || undefined,
        },
      });
    } catch (error) {
      logger.error('Error in automodRuleCreate event:', error);
    }
  },
};
