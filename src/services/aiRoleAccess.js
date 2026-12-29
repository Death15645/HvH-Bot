import { BOT_DEVELOPER_ID } from './aiIdentity.js';
import { isBotOwner } from '../config/bot.js';

export const AI_OWNER_ID = process.env.AI_OWNER_ID || BOT_DEVELOPER_ID;
export const AI_ROLE_DENIED = '\u{1F512} AI features are available only to my owner and members with an authorized role.';

export const isAiOwner = member => {
  const id = member?.id || member?.user?.id;
  return Boolean(id) && (id === AI_OWNER_ID || isBotOwner(id));
};

// The owner, or anyone holding a role added with /airoles.
export function canUseAi(member, config, guildId) {
  if (isAiOwner(member)) return true;
  const allowed = new Set((config?.aiRoleIds || []).map(String).filter(id => id !== String(guildId)));
  if (!member || !allowed.size) return false;
  const roles = Array.isArray(member.roles) ? member.roles : [...(member.roles?.cache?.keys() || [])];
  return roles.some(role => allowed.has(String(role)));
}
