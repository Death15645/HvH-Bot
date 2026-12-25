// loggingUi.js

import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { EVENT_TYPES } from '../../services/loggingService.js';

const EVENT_TYPES_BY_CATEGORY = Object.values(EVENT_TYPES).reduce((accumulator, eventType) => {
  const [category] = eventType.split('.');
  if (!accumulator[category]) {
    accumulator[category] = [];
  }
  accumulator[category].push(eventType);
  return accumulator;
}, {});

export const DASHBOARD_CATEGORIES = [
  'message',
  'channel',
  'emoji',
  'event',
  'poll',
  'automod',
  'role',
  'moderation',
  'server',
  'member',
  'user',
  'voice',
  'thread',
  'soundboard',
  'leveling',
  'reactionrole',
  'giveaway',
  'counter',
  'application',
  'report',
];

const DASHBOARD_CATEGORY_EMOJIS = {
  message: '✉️',
  channel: '📁',
  emoji: '😀',
  event: '📅',
  poll: '📊',
  automod: '🛡️',
  role: '🏷️',
  moderation: '🔨',
  server: '⚙️',
  member: '👥',
  user: '👤',
  voice: '🔊',
  thread: '🧵',
  soundboard: '🔔',
  leveling: '📈',
  reactionrole: '🎭',
  giveaway: '🎁',
  counter: '📊',
  application: '📝',
  report: '🚨',
};

export const DASHBOARD_CATEGORY_LABELS = {
  message: 'Messages',
  channel: 'Channels',
  emoji: 'Emoji & Stickers',
  event: 'Events',
  poll: 'Polls',
  automod: 'AutoMod',
  role: 'Roles',
  moderation: 'Moderation',
  server: 'Server',
  member: 'Members',
  user: 'Users',
  voice: 'Voice',
  thread: 'Threads',
  soundboard: 'Soundboard',
  leveling: 'Leveling',
  reactionrole: 'Reaction Roles',
  giveaway: 'Giveaways',
  counter: 'Counters',
  application: 'Applications',
  report: 'Reports',
};

function createBackButton() {
  return new ButtonBuilder()
    .setCustomId('log_dash_back')
    .setLabel('Back to Dashboard')
    .setStyle(ButtonStyle.Secondary);
}

function createCategoryToggleButtons(enabledEvents = {}, loggingEnabled = false) {
  const buttons = DASHBOARD_CATEGORIES.map((category) => {
    const wildcardDisabled = enabledEvents[`${category}.*`] === false;
    const categoryEvents = EVENT_TYPES_BY_CATEGORY[category] || [];
    const allEnabled = categoryEvents.length === 0
      ? true
      : categoryEvents.every((t) => enabledEvents[t] !== false);
    const isEnabled = loggingEnabled && !wildcardDisabled && allEnabled;
    const emoji = DASHBOARD_CATEGORY_EMOJIS[category] || '📌';
    const label = DASHBOARD_CATEGORY_LABELS[category] || category;

    return new ButtonBuilder()
      .setCustomId(`log_dash_toggle:${category}.*`)
      .setLabel(`${emoji} ${label}`)
      .setStyle(isEnabled ? ButtonStyle.Success : ButtonStyle.Danger);
  });

  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) {
    rows.push(new ActionRowBuilder().addComponents(buttons.slice(i, i + 5)));
  }
  return rows;
}

export function createLoggingMainMenuSelect() {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('log_dash_menu')
      .setPlaceholder('Choose a setting to configure…')
      .addOptions(
        new StringSelectMenuOptionBuilder()
          .setLabel('Set Text Log Channel')
          .setDescription('Deleted and edited messages with files')
          .setValue('set:text')
          .setEmoji('✉️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Set Channels Log Channel')
          .setDescription('Channels, emoji, events and polls')
          .setValue('set:channels')
          .setEmoji('📁'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Set Roles Log Channel')
          .setDescription('Roles and Discord AutoMod logs')
          .setValue('set:roles')
          .setEmoji('🏷️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Set Server Log Channel')
          .setDescription('Bans, kicks, mutes, server and webhooks')
          .setValue('set:server')
          .setEmoji('🔨'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Set Users Log Channel')
          .setDescription('Users, voice, threads and soundboard')
          .setValue('set:users')
          .setEmoji('👥'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Set Applications Channel')
          .setDescription('New applications and review updates')
          .setValue('set:applications')
          .setEmoji('📝'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Set Reports Channel')
          .setDescription('User reports filed via /report')
          .setValue('set:reports')
          .setEmoji('🚨'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Clear Text Log Channel')
          .setValue('clear:text')
          .setEmoji('🗑️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Clear Channels Log Channel')
          .setValue('clear:channels')
          .setEmoji('🗑️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Clear Roles Log Channel')
          .setValue('clear:roles')
          .setEmoji('🗑️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Clear Server Log Channel')
          .setValue('clear:server')
          .setEmoji('🗑️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Clear Users Log Channel')
          .setValue('clear:users')
          .setEmoji('🗑️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Clear Applications Channel')
          .setValue('clear:applications')
          .setEmoji('🗑️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Clear Reports Channel')
          .setValue('clear:reports')
          .setEmoji('🗑️'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Event Categories')
          .setDescription('Toggle which log types are sent')
          .setValue('view:categories')
          .setEmoji('📋'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Manage Ignore Filters')
          .setDescription('Skip logs from specific users or channels')
          .setValue('view:filters')
          .setEmoji('🔇'),
      ),
  );
}

export function createLoggingMainActionRow(loggingEnabled = false) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('log_dash_toggle:logging_enabled')
      .setLabel('Logging')
      .setStyle(loggingEnabled ? ButtonStyle.Success : ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId('log_dash_refresh')
      .setLabel('Refresh')
      .setStyle(ButtonStyle.Primary),
  );
}

export function createLoggingDashboardComponents(_enabledEvents, loggingEnabled = false) {
  return [
    createLoggingMainMenuSelect(),
    createLoggingMainActionRow(loggingEnabled),
  ];
}

export function createLoggingCategoryViewComponents(enabledEvents, loggingEnabled = false) {
  const categoryRows = createCategoryToggleButtons(enabledEvents, loggingEnabled);

  const actionRow = new ActionRowBuilder().addComponents(
    createBackButton(),
    new ButtonBuilder()
      .setCustomId('log_dash_toggle:all')
      .setLabel('Toggle All Categories')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('log_dash_refresh')
      .setLabel('Refresh')
      .setStyle(ButtonStyle.Primary),
  );

  return [...categoryRows, actionRow];
}

export function createLoggingFilterComponents() {
  return [
    new ActionRowBuilder().addComponents(
      createBackButton(),
      new ButtonBuilder()
        .setCustomId('log_dash_add_filter:user')
        .setLabel('Add User Filter')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('log_dash_add_filter:channel')
        .setLabel('Add Channel Filter')
        .setStyle(ButtonStyle.Primary),
      new ButtonBuilder()
        .setCustomId('log_dash_remove_filter')
        .setLabel('Remove Filter')
        .setStyle(ButtonStyle.Danger),
    ),
  ];
}

export { EVENT_TYPES_BY_CATEGORY };
