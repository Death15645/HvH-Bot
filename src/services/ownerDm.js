// Remote control from the developer's DM. Locked to one user ID: server owners and other bot admins cannot use it.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType, PermissionFlagsBits } from 'discord.js';
import { BOT_DEVELOPER_ID } from './aiIdentity.js';
import { getGuildConfig } from './config/guildConfig.js';
import { isCommandEnabled } from './commandAccessService.js';
import { supportsPrefixExecution, executePrefixCommand, resolvePrefixAccessKey } from '../utils/messageAdapter.js';
import { resolveCommandAlias, resolveSubcommandAlias } from '../config/commands/commandAliases.js';
import { getPrefixRestriction } from '../config/commands/prefixRestrictions.js';
import { getCommandPrefix, isCommandCategoryEnabled, isBotOwner } from '../config/bot.js';
import { logger } from '../utils/logger.js';

// The developer ID plus any OWNER_IDS / AI_OWNER_ID entry.
export const isDmController = userId => userId === BOT_DEVELOPER_ID || isBotOwner(userId);

const HELP = [
  '**Owner controls**',
  '`servers`: every server I am in',
  '`memory`: how much memory I am using',
  '`server <server ID>`: details and channel IDs',
  '`leave <server ID>`: make me leave (asks to confirm)',
  '`run <server ID> <#channel or ID> <command> [options]`: run a command there',
  'Example: `run 123456789012345678 general automod status`',
  '`run` works where you are the server owner or an Administrator.'
].join('\n');

const say = (message, text) => message.channel.send({ content: text.slice(0, 2000), allowedMentions: { parse: [] } });

async function sendLines(message, lines) {
  let chunk = '';
  for (const line of lines) {
    if (chunk.length + line.length + 1 > 1900) { await say(message, chunk); chunk = ''; }
    chunk += line + '\n';
  }
  if (chunk) await say(message, chunk);
}

async function confirm(message, question) {
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('owner_confirm').setLabel('Confirm').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('owner_cancel').setLabel('Cancel').setStyle(ButtonStyle.Secondary));
  const prompt = await message.channel.send({ content: question.slice(0, 1900), components: [row], allowedMentions: { parse: [] } });
  const click = await prompt.awaitMessageComponent({ componentType: ComponentType.Button, time: 60_000, filter: i => isDmController(i.user.id) }).catch(() => null);
  if (click) await click.deferUpdate();
  const ok = click?.customId === 'owner_confirm';
  await prompt.edit({ content: (ok ? '✅ Confirmed: ' : '✖️ Cancelled: ') + question.slice(0, 1800), components: [] }).catch(() => {});
  return ok;
}

async function runCommand(message, client, guild, channelArg, commandName, args) {
  const wanted = channelArg.replace(/^<#|>$/g, '').replace(/^#/, '').toLowerCase();
  const channels = await guild.channels.fetch();
  const channel = channels.get(wanted) || channels.find(c => c?.isTextBased?.() && c.name.toLowerCase() === wanted);
  if (!channel?.isTextBased?.()) return say(message, 'I could not find that text channel. Use `server <server ID>` to list them.');

  // The bot owner controls this DM, so permissions and roles in that server are not required.
  const member = await guild.members.fetch({ user: message.author.id, force: true }).catch(() => null);
  if (!member) {
    return say(message, 'You must be a member of that server for me to run commands there.');
  }

  const name = resolveCommandAlias(commandName);
  const command = client.commands.get(name);
  if (!command) return say(message, 'No command with that name.');
  if (!supportsPrefixExecution(command) || getPrefixRestriction(command, args, resolveSubcommandAlias).blocked) {
    return say(message, `\`${name}\` (or that part of it) only works as a slash command, so I cannot run it from DM.`);
  }
  if (!isBotOwner(message.author.id) && (!isCommandCategoryEnabled(command.category) ||
      !await isCommandEnabled(client, guild.id, resolvePrefixAccessKey(command.data, args), command.category))) {
    return say(message, 'That command is disabled for that server.');
  }
  if (!await confirm(message, `Run \`${[name, ...args].join(' ')}\` in **${guild.name}** #${channel.name}?`)) return;

  // Text replies come to this DM. Replies with buttons stay in the channel, where their buttons work.
  const replies = { send: payload => (payload?.components?.length ? channel : message.channel).send(payload) };
  const remote = {
    id: message.id, client, guild, channel, member, author: message.author, content: message.content,
    attachments: message.attachments, reference: null, replyChannel: replies,
    createdTimestamp: message.createdTimestamp, createdAt: message.createdAt, deletable: false,
    react: emoji => message.react(emoji), reply: payload => message.reply(payload), delete: async () => {}
  };
  const config = await getGuildConfig(client, guild.id);
  logger.info(`Owner DM: running ${name} in guild ${guild.id}`);
  await executePrefixCommand(command, remote, args, client, config?.prefix || getCommandPrefix(), config);
  return say(message, 'Finished. Check the reply above or the channel for the result.');
}

export async function handleOwnerDm(message, client) {
  if (message.guild || message.author.bot || !isDmController(message.author.id)) return;
  const parts = message.content.trim().split(/\s+/);
  const action = (parts.shift() || '').replace(/^[?!.]/, '').toLowerCase();
  try {
    if (action === 'servers') {
      const guilds = [...client.guilds.cache.values()];
      return await sendLines(message, [`I am in **${guilds.length}** server(s):`,
        ...guilds.map(g => `• ${g.name} · \`${g.id}\` · ${g.memberCount} members · owner <@${g.ownerId}>`)]);
    }
    if (action === 'memory') {
      const mb = bytes => Math.round(bytes / 1048576) + ' MB';
      const use = process.memoryUsage();
      const messages = [...client.channels.cache.values()].reduce((sum, c) => sum + (c.messages?.cache.size || 0), 0);
      return await say(message, `Total: **${mb(use.rss)}**\nJavaScript heap: ${mb(use.heapUsed)} of ${mb(use.heapTotal)}\nBuffers and native: ${mb(use.external)}\nCached: ${client.users.cache.size} users, ${messages} messages\nUptime: ${Math.round(process.uptime() / 60)} minutes`);
    }
    if (!['server', 'leave', 'run'].includes(action)) return await say(message, HELP);

    const guild = client.guilds.cache.get(parts.shift());
    if (!guild) return await say(message, 'I am not in a server with that ID. Send `servers` to list them.');

    if (action === 'server') {
      const channels = await guild.channels.fetch();
      return await sendLines(message, [
        `**${guild.name}** · ${guild.memberCount} members · owner <@${guild.ownerId}>`,
        ...[...channels.values()].filter(c => c?.isTextBased?.()).map(c => `#${c.name} · \`${c.id}\``)]);
    }
    if (action === 'leave') {
      if (!await confirm(message, `Leave **${guild.name}** (${guild.id})? I can only return if someone invites me again.`)) return;
      logger.info(`Owner DM: leaving guild ${guild.id}`);
      await guild.leave();
      return await say(message, `I left **${guild.name}**.`);
    }
    const [channelArg, commandName, ...args] = parts;
    if (!channelArg || !commandName) return await say(message, HELP);
    return await runCommand(message, client, guild, channelArg, commandName, args);
  } catch (error) {
    logger.error('Owner DM action failed', error);
    await say(message, 'That failed: ' + error.message).catch(() => {});
  }
}
