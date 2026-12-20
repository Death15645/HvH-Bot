import { MessageFlags } from 'discord.js';
import { logger } from './logger.js';

// Discord requires a modal to be the initial response for these subcommands.
function opensModal(interaction, command) {
  if (command?.opensModal) return true;
  const subcommand = interaction.options?.getSubcommand?.(false);
  return (interaction.commandName === 'apply' && subcommand === 'submit') ||
    (interaction.commandName === 'app-admin' && subcommand === 'setup');
}

export function armCommandAcknowledgement(interaction, command) {
  if (!interaction.isChatInputCommand() || opensModal(interaction, command)) return () => {};

  const originalDefer = interaction.deferReply.bind(interaction);
  const originalReply = interaction.reply.bind(interaction);
  let pending = null;
  interaction.deferReply = options => {
    if (pending) return pending;
    pending = originalDefer(options).catch(error => {
      pending = null;
      throw error;
    });
    return pending;
  };
  interaction.reply = async options => {
    if (pending) await pending;
    return originalReply(options);
  };
  const acknowledge = () => {
    if (interaction.replied || interaction.deferred) return;
    interaction.deferReply({ flags: MessageFlags.Ephemeral })
      .catch(error => logger.warn('Could not acknowledge command in time:', error.message));
  };
  // /commands always replies privately and can acknowledge before database reads.
  if (interaction.commandName === 'commands') {
    acknowledge();
    return () => {};
  }
  const timer = setTimeout(acknowledge, 250);
  timer.unref?.();
  return () => clearTimeout(timer);
}
