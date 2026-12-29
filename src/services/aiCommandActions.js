// Helpers that let the AI agent run the bot's own slash commands.
import { PermissionFlagsBits } from 'discord.js';
import { canViewCommandInfo } from './aiCommandAccess.js';
import { isCommandRoleBlocked } from './commandRoleBlock.js';
import { isCommandEnabledInConfig } from './commandAccessService.js';
import { isCommandCategoryEnabled, isMaintenanceMode, isBotOwner } from '../config/bot.js';
import { getCommandDefaultPermissions, memberMeetsCommandPermissions } from '../utils/permissionGuard.js';

export function resolvePlanDefinition(data, plan) {
  let options = data.options || [];
  const path = plan.path || [];
  if (!Array.isArray(path) || path.length > 2) throw new Error('Invalid subcommand.');
  for (const part of path) {
    const selected = options.find(o => o.name === part && (o.type === 1 || o.type === 2));
    if (!selected) throw new Error('Invalid subcommand.');
    options = selected.options || [];
  }
  if (options.some(o => o.type === 1 || o.type === 2)) throw new Error('Choose a subcommand.');
  const values = new Map();
  for (const entry of plan.options || []) {
    if (values.has(entry.name) || !options.some(o => o.name === entry.name)) throw new Error('Invalid command options.');
    values.set(entry.name, entry.value);
  }
  for (const option of options) if (option.required && !values.has(option.name))
    throw new Error('Please provide ' + option.name + '.');
  return { definitions: options, values, path };
}

function explicitId(value, question, allowedExtra = []) {
  const id = String(value).replace(/^<[@#!&]+|>$/g, '');
  if (!/^\d{17,20}$/.test(id)) return null;
  const mentioned = (String(question).match(/\d{17,20}/g) || []).includes(id);
  return mentioned || allowedExtra.includes(id) ? id : null;
}

export async function resolveOptions(definition, { guild, channel, client, source, question, replyId }) {
  const resolved = new Map();
  for (const option of definition.definitions) {
    if (!definition.values.has(option.name)) continue;
    const raw = String(definition.values.get(option.name));
    const entry = { name: option.name, type: option.type, value: raw };
    if (option.type === 3) {
      if (raw.length < (option.min_length || 0) || raw.length > (option.max_length || 6000)) throw new Error('Invalid ' + option.name + '.');
    } else if (option.type === 4 || option.type === 10) {
      const n = Number(raw);
      if (!raw.trim() || !Number.isFinite(n) || (option.type === 4 && !Number.isSafeInteger(n)) ||
          (option.min_value != null && n < option.min_value) || (option.max_value != null && n > option.max_value))
        throw new Error('Invalid ' + option.name + '.');
      entry.value = n;
    } else if (option.type === 5) {
      if (!['true', 'false'].includes(raw.toLowerCase())) throw new Error('Invalid ' + option.name + '.');
      entry.value = raw.toLowerCase() === 'true';
    } else if ([6, 7, 8, 9].includes(option.type)) {
      const extra = [replyId, channel?.id].filter(Boolean);
      const id = raw === 'reply' ? replyId : raw === 'channel' ? channel?.id : explicitId(raw, question, extra);
      if (!id) throw new Error('Please mention the exact ' + option.name + ' or reply to the user.');
      entry.value = id;
      if (option.type === 6 || option.type === 9) {
        entry.member = await guild.members.fetch(id).catch(() => null);
        entry.user = entry.member?.user || await client.users.fetch(id).catch(() => null);
      }
      if (option.type === 7 || option.type === 9) entry.channel = await guild.channels.fetch(id).catch(() => null);
      if (option.type === 8 || option.type === 9) entry.role = await guild.roles.fetch(id).catch(() => null);
      if ((option.type === 6 && !entry.user) || (option.type === 7 && !entry.channel) ||
          (option.type === 8 && !entry.role) || (option.type === 9 && !entry.user && !entry.role))
        throw new Error('Could not find ' + option.name + ' in this server.');
      if (entry.channel && (entry.channel.guildId !== guild.id ||
          (option.channel_types && !option.channel_types.includes(entry.channel.type))))
        throw new Error('Invalid channel for ' + option.name + '.');
    } else if (option.type === 11) {
      const files = [...(source?.attachments?.values() || [])];
      entry.attachment = files.find(file => file.name === raw) || null;
      if (!entry.attachment) throw new Error('Attach the requested file to your message.');
      entry.value = entry.attachment.id;
    } else throw new Error('This option needs the normal slash command.');
    if (option.choices?.length && !option.choices.some(choice => choice.value === entry.value))
      throw new Error('Choose a valid value for ' + option.name + '.');
    resolved.set(option.name, entry);
  }
  return resolved;
}

export function installOptions(interaction, resolved, path) {
  const get = name => resolved.get(name) || null;
  const value = name => get(name)?.value ?? null;
  interaction.options = {
    get, getString: value, getInteger: value, getNumber: value, getBoolean: value,
    getUser: name => get(name)?.user || null, getMember: name => get(name)?.member || null,
    getChannel: name => get(name)?.channel || null, getRole: name => get(name)?.role || null,
    getMentionable: name => get(name)?.member || get(name)?.role || get(name)?.user || null,
    getAttachment: name => get(name)?.attachment || null,
    getSubcommand: () => path.at(-1) || null,
    getSubcommandGroup: () => path.length === 2 ? path[0] : null
  };
}

export function mayRun(command, member, guild, config, client, path) {
  const memberId = member?.id || member?.user?.id;
  if (memberId && isBotOwner(memberId)) return true;
  if (!canViewCommandInfo(member, guild) || isCommandRoleBlocked(config, member, guild.id)) return false;
  if (!isCommandCategoryEnabled(command.category) || (isMaintenanceMode() && !isBotOwner(member.id))) return false;
  const name = command.data.name;
  if (!isCommandEnabledInConfig(config, [name, ...path].join(' '), command.category)) return false;
  const json = command.data.toJSON();
  if (json.default_member_permissions === '0' && !member.permissions.has(PermissionFlagsBits.Administrator)) return false;
  const required = getCommandDefaultPermissions(json);
  return required == null || memberMeetsCommandPermissions(member, required, { guildConfig: config, commandCategory: command.category });
}

