import { resolveSubcommandAlias } from '../config/commands/commandAliases.js';
// messageAdapter.js

import { mapArgumentsToOptions } from './prefixParser.js';
import { createEmbed } from './embeds.js';
import { handleInteractionError } from './errorHandler.js';
import { logger } from './logger.js';
import { InteractionHelper } from './interactionHelper.js';
import { SLASH_ONLY_COMMANDS } from '../config/commands/prefixRestrictions.js';
import { getCommandPrefix } from '../config/bot.js';
import { ResponseCoordinator, buildPrefixUsage } from './responseCoordinator.js';
import { enforceDefaultCommandPermissions } from './permissionGuard.js';
import { isImage } from './messageImages.js';
import { startCommandReaction, clearCommandReaction } from './messageReactions.js';
import { trackUserCommand } from '../services/antinukeService.js';

export { buildPrefixUsage };

function getCommandJson(commandData) {
  return commandData?.toJSON ? commandData.toJSON() : commandData;
}

export function resolveSlashAccessKey(interaction) {
  const subcommandGroup = interaction.options.getSubcommandGroup(false);
  const subcommand = interaction.options.getSubcommand(false);

  if (subcommandGroup && subcommand) {
    return `${interaction.commandName} ${subcommandGroup} ${subcommand}`;
  }

  if (subcommand) {
    return `${interaction.commandName} ${subcommand}`;
  }

  return interaction.commandName;
}

export function resolvePrefixAccessKey(commandData, args) {
  const options = mapArgumentsToOptions(args, commandData);
  const subcommand = options.getSubcommand();
  const subcommandGroup = options.getSubcommandGroup();
  const commandName = getCommandJson(commandData)?.name;

  if (!commandName) {
    return null;
  }

  if (subcommandGroup && subcommand) {
    return `${commandName} ${subcommandGroup} ${subcommand}`;
  }

  if (subcommand) {
    return `${commandName} ${subcommand}`;
  }

  return commandName;
}

export function createMockInteraction(message, commandData, args, replyTarget = null) {
  if (commandData?.name === 'dm' && /^<@!?\d+>$|^\d{17,20}$/.test(args[0] || '') && args.length >= 2) {
    args = [args[1], args[0], ...args.slice(2)];
  }
  const options = mapArgumentsToOptions(args, commandData);
  const commandStartTime = Date.now();

  const mockInteraction = {
    user: message.author,
    member: message.member,
    get memberPermissions() {
      return message.member?.permissions ?? null;
    },

    channel: message.channel,
    channelId: message.channel?.id,
    guild: message.guild,
    guildId: message.guild?.id,
    inGuild: () => Boolean(message.guild),
    inCachedGuild: () => Boolean(message.guild),
    isChatInputCommand: () => true,

    commandName: commandData?.name || null,
    commandId: message.id,
    id: message.id,

    options: {
      get: (name) => options.get(name),
      getString: (name) => options.getString(name),
      getAttachment: (name) => {
        const attachments = [...message.attachments.values()];
        if (name === 'file') return attachments.find(file => !isImage(file)) || null;
        const files = attachments.filter(isImage);
        const embedFormat = options.getString('format') === 'embed';
        if (name === 'thumbnail') return (embedFormat ? files[0] : files[1]) || null;
        return (embedFormat ? files[1] : files[0]) || null;
      },
      getUser: (name) => {
        if ((name === 'target' || name === 'user') && replyTarget?.user) return replyTarget.user;
        const userId = options.getUser(name);
        if (!userId || !message.guild) return null;

        const mentionMatch = userId.match(/<@!?(\d+)>/);
        const id = mentionMatch ? mentionMatch[1] : userId;

        return message.guild.members.cache.get(id)?.user || message.client?.users?.cache?.get(id) || null;
      },
      getMember: (name) => {
        if (name === 'target' && replyTarget?.member) return replyTarget.member;
        const userId = options.getUser(name);
        if (!userId || !message.guild) return null;

        const mentionMatch = userId.match(/<@!?(\d+)>/);
        const id = mentionMatch ? mentionMatch[1] : userId;

        return message.guild.members.cache.get(id) ?? null;
      },
      getChannel: (name) => {
        const channelId = options.getString(name);
        if (!channelId || !message.guild) return null;

        const mentionMatch = channelId.match(/<#(\d+)>/);
        const id = mentionMatch ? mentionMatch[1] : channelId;

        return message.guild.channels.cache.get(id) || null;
      },
      getRole: (name) => {
        const roleId = options.getString(name);
        if (!roleId || !message.guild) return null;

        const mentionMatch = roleId.match(/<@&(\d+)>/);
        const id = mentionMatch ? mentionMatch[1] : roleId;

        return message.guild.roles.cache.get(id) || null;
      },
      getInteger: (name) => options.getInteger(name),
      getBoolean: (name) => options.getBoolean(name),
      getSubcommand: () => options.getSubcommand(),
      getSubcommandGroup: () => options.getSubcommandGroup(),
      validateRequired: () => options.validateRequired(),
      _hoistedOptions: args.map((arg, index) => ({
        name: commandData?.options?.[index]?.name || `arg${index}`,
        value: arg,
        type: 3,
      })),
    },

    createdTimestamp: message.createdTimestamp,
    createdAt: message.createdAt,
    _commandStartTime: commandStartTime,
    _isPrefixCommand: true,

    client: message.client,

    deferred: false,
    replied: false,
    _replyMessage: null,

    deleteReply: async () => {
      const replyMessage = coordinator.getReplyMessage();
      if (replyMessage?.deletable) {
        return replyMessage.delete();
      }
      if (message.deletable) {
        return message.delete();
      }
    },

    fetchReply: async () => coordinator.getReplyMessage() || message,

    ephemeral: false,
    webhook: null,
  };

  const coordinator = ResponseCoordinator.attach(mockInteraction, { message });

  mockInteraction.reply = (payload) => coordinator.respond(payload);
  mockInteraction.editReply = (payload) => coordinator.edit(payload);
  mockInteraction.followUp = (payload) => coordinator.followUp(payload);
  mockInteraction.deferReply = () => coordinator.deferLocal();

  InteractionHelper.patchInteractionResponses(mockInteraction);

  return mockInteraction;
}

function parseTimeoutMinutes(value) {
  if (typeof value !== 'string') return value;
  const normalized = value.trim().toLowerCase();
  const match = normalized.match(/^(\d+(?:\.\d+)?)(s|m|h|d|w)$/);
  if (!match) return value;

  const amount = Number(match[1]);
  const minutesPerUnit = { s: 1 / 60, m: 1, h: 60, d: 1440, w: 10080 }[match[2]];
  return Math.max(1, Math.ceil(amount * minutesPerUnit));
}

async function getRepliedMessage(message) {
  if (message.referencedMessage) return message.referencedMessage;
  const referencedMessageId = message.reference?.messageId;
  if (!referencedMessageId) return null;

  if (typeof message.fetchReference === 'function') {
    const referencedMessage = await message.fetchReference().catch(() => null);
    if (referencedMessage) return referencedMessage;
  }

  // Some Discord.js message states do not resolve fetchReference(), but the
  // referenced message can still be fetched directly from this channel.
  if (message.channel?.messages?.fetch) {
    return message.channel.messages.fetch(referencedMessageId).catch(() => null);
  }
  return null;
}

export function supportsPrefixExecution(command) {
  if (command.prefixOnly === false || command.slashOnly === true) {
    return false;
  }

  const commandName = command.data?.name?.toLowerCase();
  if (commandName && SLASH_ONLY_COMMANDS.has(commandName)) {
    return false;
  }

  if (command.prefixExecute) {
    return true;
  }

  return !!command.execute;
}

export async function executePrefixCommand(command, message, args, client, prefixOverride = null, guildConfig = null) {
  let commandArgs = [...args];
  let invitesChannelOnly = false;
  if (command.data?.name === 'airoles' && ['add', 'remove'].includes(commandArgs[0]?.toLowerCase()) && commandArgs.length > 2) {
    commandArgs = [commandArgs[0], commandArgs.slice(1).join(' ')];
  }
  const targetPattern = /^(?:<@!?\d+>|\d{17,20})$/;
  if (command.data?.name === 'dm' && targetPattern.test(commandArgs[0] || '') && commandArgs.length > 1) {
    commandArgs = [commandArgs.slice(1).join(' '), commandArgs[0]];
  } else if (command.data?.name === 'dm' && targetPattern.test(commandArgs[0] || '') && message.attachments?.size) {
    commandArgs = ['', commandArgs[0]];
  }
  if (command.data?.name === 'say' && commandArgs.length) {
    const parts = [...commandArgs];
    const channel = /^<#\d+>$|^\d{17,20}$/.test(parts.at(-1)) ? parts.pop() : null;
    const format = ['normal', 'embed'].includes(parts.at(-1)?.toLowerCase()) ? parts.pop().toLowerCase() : 'normal';
    commandArgs = [parts.join(' '), format, ...(channel ? [channel] : [])];
  }
  if (command.data?.name === 'invites') {
    const first = commandArgs[0] || '';
    const channelMention = /^<#\d+>$/.test(first);
    const channelWord = ['logs', 'log', 'channel'].includes(first.toLowerCase());
    if (channelMention || channelWord) {
      commandArgs = ['', channelMention ? first : (commandArgs[1] || '')];
      invitesChannelOnly = true;
    }
  }
  let replyTarget = null;
  const commandJson = getCommandJson(command.data);
  const firstOption = commandJson?.options?.find((option) => option.type !== 1 && option.type !== 2);
  if (commandJson?.name === 'dm' && !targetPattern.test(commandArgs[1] || '')) {
    const referenced = await getRepliedMessage(message);
    if (referenced?.author && !referenced.author.bot) {
      replyTarget = { user: referenced.author, member: referenced.member || null };
    }
  }
  const expectsUserTarget = firstOption?.type === 6;
  const suppliedTarget = commandArgs[0] && /^<@!?\d+>$|^\d{17,20}$/.test(commandArgs[0]);

  if (expectsUserTarget && !suppliedTarget && !invitesChannelOnly) {
    const repliedMessage = await getRepliedMessage(message);
    if (repliedMessage?.author?.id) {
      commandArgs.unshift(`<@${repliedMessage.author.id}>`);
      const member = message.guild
        ? await message.guild.members.fetch(repliedMessage.author.id).catch(() => null)
        : null;
      replyTarget = {
        user: member?.user ?? repliedMessage.author,
        member,
      };
      if (!replyTarget.member && message.guild?.members?.cache?.has(repliedMessage.author.id)) {
        replyTarget.member = message.guild.members.cache.get(repliedMessage.author.id);
        replyTarget.user = replyTarget.member.user;
      }
    }
  }

  if (commandJson?.name === 'timeout' && commandArgs.length > 1) {
    commandArgs[1] = parseTimeoutMinutes(commandArgs[1]);
  }


  // Resolve Discord objects before the synchronous options getters run.
  const defs = commandJson?.options || [];
  let optionArgs = commandArgs;
  let optionDefs = defs.filter(o => o.type !== 1 && o.type !== 2);
  const group = defs.find(o => o.type === 2 && o.name === commandArgs[0]?.toLowerCase());
  if (group) {
    optionDefs = group.options?.find(o => o.name === commandArgs[1]?.toLowerCase())?.options || [];
    optionArgs = commandArgs.slice(2);
  } else if (defs.some(o => o.type === 1)) {
    optionDefs = defs.find(o => o.type === 1 && o.name === resolveSubcommandAlias(commandArgs[0] || ''))?.options || [];
    optionArgs = commandArgs.slice(1);
  }
  if (optionDefs.at(-1)?.type === 3 && optionArgs.length > optionDefs.length) {
    const last = optionDefs.length - 1;
    const merged = optionArgs.slice(last).join(' ');
    commandArgs = [...commandArgs.slice(0, commandArgs.length - optionArgs.length + last), merged];
    optionArgs = [...optionArgs.slice(0, last), merged];
  }
  if (message.guild) await Promise.all(optionDefs.map(async (opt, index) => {
    const value = optionArgs[index];
    if (typeof value !== 'string') return;
    const id = value.replace(/^<[@#!&]+|>$/g, '');
    if (!/^\d{17,20}$/.test(id)) return;
    if (opt.type === 6) {
      await message.client.users.fetch(id).catch(() => null);
      await message.guild.members.fetch(id).catch(() => null);
    }
    if (opt.type === 7) await message.guild.channels.fetch(id).catch(() => null);
    if (opt.type === 8) await message.guild.roles.fetch(id).catch(() => null);
  }));
  const mockInteraction = createMockInteraction(message, command.data, commandArgs, replyTarget);
  const coordinator = mockInteraction._responseCoordinator;
  const prefix = prefixOverride || getCommandPrefix();
  let loadingReaction = null;

  try {
    const permissionAllowed = await enforceDefaultCommandPermissions(mockInteraction, command, {
      source: 'messageAdapter.executePrefixCommand',
      guildConfig,
    });
    if (!permissionAllowed) {
      return;
    }

    const validation = mockInteraction.options.validateRequired();
    if (!validation.valid) {
      await coordinator.respondUsageFromCommand(prefix, command.data, validation);
      return;
    }

    loadingReaction = await startCommandReaction(message);
    trackUserCommand(message.guild?.id, message.author.id, command.data?.name, name => {
      try { return mockInteraction.options.getUser(name) || mockInteraction.options.getString(name); } catch { return null; }
    });
    if (command.prefixExecute) {
      await command.prefixExecute(mockInteraction, guildConfig, client);
    } else {
      await command.execute(mockInteraction, guildConfig, client);
    }
  } catch (error) {
    await handleInteractionError(mockInteraction, error, {
      type: 'prefix_command',
      command: command.data?.name,
      source: 'messageAdapter.executePrefixCommand',
    });
  } finally {
    await clearCommandReaction(loadingReaction, client.user?.id);
  }
}
