import { checkAutoHide } from '../services/emergencyChannelPrivacy.js';
import { isCommandRoleBlocked } from '../services/commandRoleBlock.js';
import { Events } from 'discord.js';
import { logger } from '../utils/logger.js';
import { checkRateLimit } from '../utils/rateLimiter.js';
import { parsePrefixCommand } from '../utils/prefixParser.js';
import { supportsPrefixExecution, executePrefixCommand, resolvePrefixAccessKey } from '../utils/messageAdapter.js';
import { resolveCommandAlias, resolveSubcommandAlias } from '../config/commands/commandAliases.js';
import { getPrefixRestriction } from '../config/commands/prefixRestrictions.js';
import { getGuildConfig } from '../services/config/guildConfig.js';
import { getCommandPrefix, getBotMessage, isBotOwner, isCommandCategoryEnabled, isMaintenanceMode } from '../config/bot.js';
import { enforceAbuseProtection, formatCooldownDuration } from '../utils/abuseProtection.js';
import { createEmbed } from '../utils/embeds.js';
import { isCommandEnabled } from '../services/commandAccessService.js';
import { processAutomodMessage } from '../services/automodService.js';
import { handleOwnerDm } from '../services/ownerDm.js';
import { handleAiChatMessage } from '../services/aiChatMessages.js';
import { handleAutoReactor } from '../services/autoReactorService.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { cacheMessageForLogs } from '../services/messageLogCache.js';
import { formatLogLine } from '../utils/logging/logEmbeds.js';
import { truncate, userLabel } from '../utils/logging/detailHelpers.js';

export default {
  name: Events.MessageCreate,
  async execute(message, client) {
    try {
      if (message.author.bot) return;
      if (!message.guild) return await handleOwnerDm(message, client); // ignores everyone but the developer

      cacheMessageForLogs(message);
      if (message.poll) {
        void logPollCreated(message, client).catch(error => logger.debug('Poll log failed: ' + error.message));
      }

      logger.debug(`Message received from ${message.author.tag}: ${message.content}`);

      void checkAutoHide(message, client).catch(error => logger.error('AutoHide check failed', error));
      const roleConfig = await getGuildConfig(client, message.guild.id);
      const automodProcessed = await processAutomodMessage(message, client);
      if (automodProcessed) return;

      void handleAutoReactor(message, client).catch(error => logger.debug('Auto reactor failed: ' + error.message));

      if (await handleAiChatMessage(message, client, roleConfig)) return;
      // Command role blocks do not apply to the AI command: AI access is set with /airoles.
      const typed = parsePrefixCommand(message.content, roleConfig?.prefix || getCommandPrefix());
      if (resolveCommandAlias(typed?.commandName || '') !== 'ask' &&
          isCommandRoleBlocked(roleConfig, message.member, message.guild.id)) return;
      await handlePrefixCommand(message, client, roleConfig);

    } catch (error) {
      logger.error('Error in messageCreate event:', error);
    }
  }
};

async function logPollCreated(message, client) {
  const poll = message.poll;
  if (!poll) return;

  const answers = [...poll.answers.values()].map((answer, index) => {
    const emoji = answer.emoji?.toString?.() || '';
    const text = answer.text || emoji || `Answer ${index + 1}`;
    return `${index + 1}. ${text}`;
  });

  const lines = [
    formatLogLine('Author', userLabel(message.author)),
    formatLogLine('Channel', message.channel ? `${message.channel.name} ${message.channel}` : 'Unknown'),
    formatLogLine('Question', poll.question?.text || '(no question)'),
    formatLogLine('Answers', answers.join(' | ') || 'None'),
  ];
  if (poll.allowMultiselect) lines.push(formatLogLine('Multiple choices', 'Yes'));
  if (poll.expiresTimestamp) {
    lines.push(formatLogLine('Ends', `<t:${Math.floor(poll.expiresTimestamp / 1000)}:R>`));
  }

  await logEvent({
    client,
    guildId: message.guild.id,
    eventType: EVENT_TYPES.POLL_CREATE,
    data: {
      title: 'Poll created',
      lines,
      quoted: true,
      section: { title: 'Poll', body: truncate(poll.question?.text || '(no question)', 500) },
      userId: message.author.id,
      channelId: message.channel.id,
    },
  });
}

async function handlePrefixCommand(message, client, roleConfig) {
  try {
    const guildConfig = roleConfig;
    const prefix = guildConfig?.prefix || getCommandPrefix();
    const parsed = parsePrefixCommand(message.content, prefix);
    
    if (!parsed) {
      return; 
    }

    let { commandName, args } = parsed;
    const musicPrefixShortcut = commandName.toLowerCase();
    const MUSIC_PREFIX_SHORTCUTS = new Set(['leave', 'pause', 'resume', 'skip', 'stop', 'volume']);
    if (MUSIC_PREFIX_SHORTCUTS.has(musicPrefixShortcut)) {
      commandName = 'music';
      args = [musicPrefixShortcut, ...args];
    }

    logger.info(`Prefix command detected: ${commandName}, args: ${args.join(', ')}`);

    const resolvedCommandName = resolveCommandAlias(commandName);
    logger.info(`Resolved command name: ${resolvedCommandName}`);
    const command = client.commands.get(resolvedCommandName);

    if (!command) {
      logger.warn(`Command not found: ${resolvedCommandName}`);
      return; 
    }

    const ownerUser = isBotOwner(message.author.id);

    if (isMaintenanceMode() && !ownerUser) {
      await message.channel.send({
        embeds: [createEmbed({
          title: 'Maintenance Mode',
          description: getBotMessage('maintenanceMode'),
          color: 'warning',
        })],
      }).catch(() => {});
      return;
    }

    if (!ownerUser && !isCommandCategoryEnabled(command.category)) {
      await message.channel.send({
        embeds: [createEmbed({
          title: 'Feature Disabled',
          description: getBotMessage('commandDisabled'),
          color: 'error',
        })],
      }).catch(() => {});
      return;
    }

    const restriction = getPrefixRestriction(command, args, resolveSubcommandAlias);
    if (!supportsPrefixExecution(command) || restriction.blocked) {
      if (restriction.blocked && restriction.reason) {
        const embed = createEmbed({
          title: 'Slash Command Only',
          description: `${restriction.reason}\nUse \`/${resolvedCommandName}\` instead.`,
          color: 'info',
        });
        await message.channel.send({ embeds: [embed] }).catch(() => {});
      }
      return;
    }

    if (!ownerUser && !(await isCommandEnabled(client, message.guild.id, resolvePrefixAccessKey(command.data, args), command.category))) {
      const embed = createEmbed({
        title: 'Command Disabled',
        description: 'This command has been disabled for this server.',
        color: 'error',
      });
      await message.channel.send({ embeds: [embed] }).catch(() => {});
      return;
    }

    const mockInteractionForProtection = {
      guildId: message.guild.id,
      user: message.author,
    };
    const abuseProtection = await enforceAbuseProtection(
      mockInteractionForProtection,
      command,
      resolvedCommandName,
    );
    if (!abuseProtection.allowed) {
      const formattedCooldown = formatCooldownDuration(abuseProtection.remainingMs);
      const embed = createEmbed({
        title: 'Command Cooldown',
        description: `This command is on cooldown. Please wait ${formattedCooldown} before trying again.`,
        color: 'error',
      });
      await message.channel.send({ embeds: [embed] }).catch(() => {});
      return;
    }

    logger.info(`Executing prefix command: ${prefix}${commandName} (resolved to ${resolvedCommandName}) by ${message.author.tag}`);
    
    await executePrefixCommand(command, message, args, client, prefix, guildConfig);
  } catch (error) {
    logger.error('Error handling prefix command:', error);
  }
}
