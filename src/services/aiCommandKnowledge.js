import { PermissionsBitField } from 'discord.js';
import { isCommandEnabledInConfig } from './commandAccessService.js';
import { BOT_DEVELOPER_ID } from './aiIdentity.js';

function words(value) {
  return new Set(String(value || '').toLowerCase().match(/[a-z0-9]+/g) || []);
}

function describeOptions(options = [], depth = 0) {
  if (depth > 2) return '';
  return options.map(option => {
    if (option.type === 1 || option.type === 2) {
      const children = describeOptions(option.options, depth + 1);
      return option.name + ' — ' + (option.description || '') + (children ? ' [' + children + ']' : '');
    }
    const choices = option.choices?.map(choice => choice.name).join(', ');
    return option.name + (option.required ? ' (required)' : ' (optional)') +
      ' — ' + (option.description || '') + (choices ? ' [choices: ' + choices + ']' : '');
  }).join('; ');
}

export function buildBotKnowledge(client, question, { prefix = '?', context = '', guildConfig = null, guild = null } = {}) {
  if (!client?.commands?.values) return '';
  const query = words(question + ' ' + String(context).slice(0, 1500));
  const catalog = [];
  for (const command of client.commands.values()) {
    try {
      const data = command.data?.toJSON?.();
      if (!data?.name || data.type && data.type !== 1) continue;
      const nameWords = words(data.name);
      const categoryWords = words(command.category);
      let score = query.has(data.name.toLowerCase()) ? 10 : 0;
      for (const word of nameWords) if (word.length > 2 && query.has(word)) score += 3;
      for (const word of categoryWords) if (query.has(word)) score += 1;
      for (const option of data.options || []) {
        if ((option.type === 1 || option.type === 2) && query.has(option.name.toLowerCase())) score += 2;
      }
      const enabled = !guildConfig || isCommandEnabledInConfig(guildConfig, data.name, command.category);
      catalog.push({ data, category: command.category || 'Other', score, enabled });
    } catch {}
  }
  const names = catalog.map(item => item.data.name + (item.enabled ? '' : ' (disabled here)')).sort().join(', ');
  const details = catalog.filter(item => item.score > 0).sort((a, b) => b.score - a.score).slice(0, 10).map(item => {
    const { data } = item;
    let permissions = 'No default permission restriction';
    try {
      if (data.default_member_permissions) {
        const flags = new PermissionsBitField(BigInt(data.default_member_permissions)).toArray();
        if (flags.length) permissions = flags.join(', ');
      }
    } catch {}
    return '/' + data.name + ' — ' + (data.description || '') + ' | Category: ' + item.category +
      ' | ' + (item.enabled ? 'Enabled in server' : 'Disabled in server') +
      ' | Permissions: ' + permissions + ' | Options: ' + (describeOptions(data.options) || 'None');
  }).join('\n');
  return 'Bot name: ' + (client.user?.username || 'Discord bot') +
    '\nConfigured bot developer and owner ID: ' + BOT_DEVELOPER_ID +
    '\nDiscord server owner ID: ' + (guild?.ownerId || 'Unknown') +
    '\nPrefix: ' + String(prefix).slice(0, 12) +
    '\nRegistered commands: ' + names +
    '\nRelevant command details:\n' + details.slice(0, 18000) +
    '\nCommand permissions and server settings can affect access. Use slash option names for examples when prefix syntax is uncertain.';
}
