export const AI_ROLE_DENIED = '🔒 AI features are available only to members with an authorized role. Ask a server administrator about AI access.';

export function canUseAi(member, config, guildId) {
  const allowed = new Set((config?.aiRoleIds || []).map(String).filter(id => id !== String(guildId)));
  if (!member || !allowed.size) return false;
  const roles = Array.isArray(member.roles) ? member.roles : [...(member.roles?.cache?.keys() || [])];
  return roles.some(role => allowed.has(String(role)));
}
