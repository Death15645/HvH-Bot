import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';

export function canViewCommandInfo(member, guild, fallbackPermissions = null) {
  if (member?.id && member.id === guild?.ownerId) return true;
  try {
    const permissions = new PermissionsBitField(member?.permissions ?? fallbackPermissions ?? 0n);
    return permissions.has(PermissionFlagsBits.Administrator) || permissions.has(PermissionFlagsBits.ManageGuild);
  } catch { return false; }
}
