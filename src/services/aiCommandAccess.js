import { PermissionFlagsBits, PermissionsBitField } from 'discord.js';
import { askAi } from './aiAnswers.js';
import { buildBotKnowledge } from './aiCommandKnowledge.js';
import { getIdentityAnswer } from './aiIdentity.js';

export const COMMAND_INFO_DENIED = '🔒 Command details are reserved for members with Administrator or Manage Server permission.';

export function canViewCommandInfo(member, guild, fallbackPermissions = null) {
  if (member?.id && member.id === guild?.ownerId) return true;
  try {
    const permissions = new PermissionsBitField(member?.permissions ?? fallbackPermissions ?? 0n);
    return permissions.has(PermissionFlagsBits.Administrator) || permissions.has(PermissionFlagsBits.ManageGuild);
  } catch { return false; }
}

export function isCommandInfoQuestion(value, client, prefix = '?') {
  const text = String(value || '').toLowerCase();
  if (/\b(?:your|bot(?:'s)?|server|moderation|available|all|slash)\s+(?:commands?|cmds?|subcommands?)\b|\b(?:command list|command syntax|list of commands)\b/.test(text)) return true;
  if (/\b(?:list|show|explain|use|find|what are)\s+(?:the\s+)?(?:commands|cmds|subcommands)\b/.test(text)) return true;
  const tokens = text.match(/[a-z0-9_-]+/g) || [];
  const names = new Set([...(client?.commands?.values?.() || [])].map(c => c.data?.name).filter(Boolean));
  if (text.split(/\s+/).some(t => t.startsWith('/') && names.has(t.slice(1).replace(/[^a-z0-9_-]+$/, '')))) return true;
  if (prefix && text.split(/\s+/).some(t => t.startsWith(prefix.toLowerCase()) && names.has(t.slice(prefix.length)))) return true;
  const named = tokens.some((token, index) => {
    if (!names.has(token)) return false;
    const before = tokens.slice(Math.max(0, index - 3), index).join(' ');
    const after = tokens.slice(index + 1, index + 3).join(' ');
    return /(?:use|using|explain|syntax for|usage of|details of|command)\s*$/.test(before) ||
      (/(?:what does|how does|how do)\s*$/.test(before) && /^(?:work|works|do|function)/.test(after));
  });
  return named || (tokens.length === 1 && names.has(tokens[0])) ||
    /\bwhat (?:can|does) (?:you|this bot|the bot) do\b/.test(text);
}

export function isCommandInfoRequest(question, context, client, prefix) {
  return isCommandInfoQuestion(question, client, prefix) ||
    (/\b(it|that|this|more|next|how|explain)\b/i.test(question || '') && isCommandInfoQuestion(context, client, prefix));
}

export async function answerForMember({ client, guild, member, permissions, guildConfig, question, context = '', prefix = '?' }) {
  const identity = getIdentityAnswer(question, guild);
  if (identity) return identity;
  const allowed = canViewCommandInfo(member, guild, permissions);
  const commandInfo = isCommandInfoRequest(question, context, client, prefix);
  if (commandInfo && !allowed) return { text: COMMAND_INFO_DENIED, denied: true };
  const safeContext = !allowed && isCommandInfoQuestion(context, client, prefix) ? '' : context;
  const text = await askAi({
    guildId: guild.id, userId: member?.id || permissions?.userId || 'unknown', question,
    context: safeContext, allowCommandInfo: allowed,
    botKnowledge: allowed
      ? buildBotKnowledge(client, question, { prefix, context: safeContext, guildConfig, guild }) : ''
  });
  if (!allowed && /(?:^|\s)\/[a-z][a-z0-9_-]*/i.test(text) &&
      [...(client?.commands?.keys?.() || [])].some(name => new RegExp('(?:^|\\s)/' + name + '(?:\\b|$)', 'i').test(text)))
    return { text: COMMAND_INFO_DENIED, denied: true };
  return { text };
}
