export function isCommandRoleBlocked(config, member) {
  const blocked = new Set((config?.blockedCommandRoleIds || []).map(String));
  if (!blocked.size || !member?.roles) return false;
  const roles = Array.isArray(member.roles) ? member.roles : [...(member.roles.cache?.keys() || [])];
  return roles.some(id => blocked.has(String(id)));
}
