// Prefix commands use the same permission checks as slash commands.
export const SLASH_ONLY_COMMANDS = new Set();
export const GLOBAL_BLOCKED_SUBCOMMANDS = new Set();
export const GLOBAL_BLOCKED_SUBCOMMAND_GROUPS = new Set();
export const COMMAND_BLOCKED_SUBCOMMANDS = {};
export function getPrefixRestriction(command) {
  if (command?.prefixOnly === false || command?.slashOnly === true)
    return { blocked: true, reason: 'This command does not support prefix execution.' };
  return { blocked: false };
}
export function isPrefixRestrictedCommand(command) {
  return getPrefixRestriction(command).blocked;
}
