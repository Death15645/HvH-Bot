import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { isBotOwner } from '../config/bot.js';

export function canViewCommandInfo(member, guild, fallbackPermissions = null) {
  const memberId = member?.id || member?.user?.id;
  if (memberId && isBotOwner(memberId)) return true;
  if (member?.id && member.id === guild?.ownerId) return true;
  try {
    const permissions = new PermissionsBitField(member?.permissions ?? fallbackPermissions ?? 0n);
    return permissions.has(PermissionFlagsBits.Administrator) || permissions.has(PermissionFlagsBits.ManageGuild);
  } catch { return false; }
}
