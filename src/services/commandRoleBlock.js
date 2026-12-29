import { isBotOwner } from '../config/bot.js';

export function isCommandRoleBlocked(config, member, guildId = member?.guild?.id || member?.guildId) {
  const memberId = member?.id || member?.user?.id;
  if (memberId && isBotOwner(memberId)) return false;
  const blocked = new Set((config?.blockedCommandRoleIds || []).map(String));
  if (!blocked.size || !member?.roles) return false;
  const roles = (Array.isArray(member.roles) ? member.roles : [...(member.roles.cache?.keys() || [])])
    .map(String).filter(id => id !== String(guildId));
  // @everyone is implicit. Any explicitly held, unblocked role permits commands.
  return roles.length > 0 && roles.every(id => blocked.has(id));
}
