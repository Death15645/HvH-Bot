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
  if (/\b(commands?|cmds?|subcommands?|slash commands?|command list|command syntax)\b/.test(text)) return true;
  if (/(?:^|\s)\/[a-z][a-z0-9_-]*/.test(text)) return true;
  const tokens = text.match(/[a-z0-9_-]+/g) || [];
  const names = new Set([...(client?.commands?.values?.() || [])].map(c => c.data?.name).filter(Boolean));
  if (prefix && text.split(/\s+/).some(t => t.startsWith(prefix.toLowerCase()) && names.has(t.slice(prefix.length)))) return true;
  const intent = /\b(how|what|explain|list|show|use|usage|works?|help|tell|describe|guide)\b/.test(text);
  return (intent && tokens.some(t => names.has(t))) || (tokens.length === 1 && names.has(tokens[0])) ||
    /\bwhat (?:can|does) (?:you|this bot|the bot) do\b/.test(text);
}

export function isPrivateCommandRequest(question, context, client, prefix) {
  return isCommandInfoQuestion(question, client, prefix) ||
    (/\b(it|that|this|more|next|how|explain)\b/i.test(question || '') && isCommandInfoQuestion(context, client, prefix));
}

export async function answerForMember({ client, guild, member, permissions, guildConfig, question, context = '', prefix = '?' }) {
  const identity = getIdentityAnswer(question, guild);
  if (identity) return { ...identity, privateReply: false };
  const allowed = canViewCommandInfo(member, guild, permissions);
  const commandInfo = isPrivateCommandRequest(question, context, client, prefix);
  if (commandInfo && !allowed) return { text: COMMAND_INFO_DENIED, denied: true };
  const safeContext = !allowed && isCommandInfoQuestion(context, client, prefix) ? '' : context;
  const text = await askAi({
    guildId: guild.id, userId: member?.id || permissions?.userId || 'unknown', question,
    context: safeContext, allowCommandInfo: allowed && commandInfo,
    botKnowledge: allowed && commandInfo
      ? buildBotKnowledge(client, question, { prefix, context: safeContext, guildConfig, guild }) : ''
  });
  if (!commandInfo && isCommandInfoQuestion(text, client, prefix)) {
    return { text: allowed ? '🔒 Please ask directly about the command so I can answer privately.' : COMMAND_INFO_DENIED, denied: !allowed };
  }
  return { text, privateReply: commandInfo };
}
