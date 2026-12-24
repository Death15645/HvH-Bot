// Role-based command access rules set with /commandaccess.
// Config shape: commandAccess: { [commandName]: { [roleId]: 'allow' | 'deny' } }
import { isBotOwner } from '../config/bot.js';

export function normalizeCommandName(name) {
  return String(name || '').trim().toLowerCase().replace(/^[!/]+/, '').split(/\s+/)[0] || '';
}

function memberRoleIds(member) {
  const roles = member?.roles;
  if (!roles) return [];
  if (Array.isArray(roles)) return roles.map(String);
  const cached = roles.cache;
  if (cached && typeof cached.keys === 'function') return [...cached.keys()].map(String);
  return [];
}

// Returns 'allow', 'deny', or null when no rule applies.
export function getCommandAccessOverride(config, member, guildId, commandName) {
  if (!member) return null;
  const memberId = String(member.id || member.user?.id || '');
  const ownerId = member.guild?.ownerId ? String(member.guild.ownerId) : null;
  if (memberId && (isBotOwner(memberId) || (ownerId && ownerId === memberId))) return 'allow';

  const name = normalizeCommandName(commandName);
  const rules = config?.commandAccess?.[name];
  if (!name || !rules || typeof rules !== 'object') return null;

  let allowed = false;
  let denied = false;
  for (const roleId of memberRoleIds(member)) {
    const action = rules[roleId];
    if (action === 'allow') allowed = true;
    else if (action === 'deny') denied = true;
  }
  if (allowed) return 'allow';
  if (denied) return 'deny';
  return null;
}

export function isCommandAccessAllowed(config, member, guildId, commandName) {
  return getCommandAccessOverride(config, member, guildId, commandName) === 'allow';
}
