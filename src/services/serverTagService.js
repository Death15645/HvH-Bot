// Gives a role to members who wear this server's tag, and removes it when they stop.
import { PermissionFlagsBits } from 'discord.js';
import { logger } from '../utils/logger.js';

const key = guildId => `guild:${guildId}:servertag`;
const DANGEROUS = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'BanMembers', 'KickMembers', 'ModerateMembers', 'MentionEveryone', 'ManageMessages'];

export async function getServerTagConfig(client, guildId) {
  return (await client.db?.get(key(guildId), null)) || { enabled: false, roleId: null, logChannelId: null };
}
export async function saveServerTagConfig(client, guildId, config) {
  if (!client.db?.set) throw new Error('Database is unavailable.');
  await client.db.set(key(guildId), config);
}

// Anyone can adopt a tag, so the role must never carry moderation powers.
export function roleProblem(guild, role) {
  if (!role || role.id === guild.id) return 'Choose a normal role.';
  if (!role.editable || role.managed) return 'That role is managed or above my highest role. Move my role above it.';
  if (DANGEROUS.some(flag => role.permissions.has(PermissionFlagsBits[flag]))) return 'That role has moderation or admin permissions. Use a role without them.';
  return null;
}

// true or false, or null when Discord has not told us.
export function wearsTag(user, guildId) {
  if (user.primaryGuild === undefined) return null;
  return user.primaryGuild?.identityEnabled === true && user.primaryGuild.identityGuildId === guildId;
}

const busy = new Set();

export async function syncMember(member, config) {
  if (!config?.enabled || !config.roleId || member.user.bot) return;
  const wearing = wearsTag(member.user, member.guild.id);
  const hasRole = member.roles.cache.has(config.roleId);
  if (wearing === null || wearing === hasRole) return;
  const lock = member.guild.id + ':' + member.id;
  if (busy.has(lock)) return;
  busy.add(lock);
  try {
    const role = await member.guild.roles.fetch(config.roleId).catch(() => null);
    const problem = roleProblem(member.guild, role);
    if (problem) return logger.warn(`Server tag role skipped in ${member.guild.id}: ${problem}`);
    await member.roles[wearing ? 'add' : 'remove'](role, wearing ? 'Adopted the server tag' : 'Removed the server tag');
    if (!config.logChannelId) return;
    const channel = await member.guild.channels.fetch(config.logChannelId).catch(() => null);
    await channel?.send({
      content: `${wearing ? '🏷️ **Server tag adopted**' : '➖ **Server tag removed**'}\nUser: <@${member.id}> (${member.user.username})\nRole ${wearing ? 'added' : 'removed'}: <@&${role.id}>`,
      allowedMentions: { parse: [] }
    });
  } catch (error) {
    logger.warn(`Server tag sync failed for ${member.id}: ${error.message}`);
  } finally { busy.delete(lock); }
}

export async function syncGuild(client, guild) {
  const config = await getServerTagConfig(client, guild.id);
  if (!config.enabled) return;
  const members = await guild.members.fetch();
  for (const member of members.values()) await syncMember(member, config);
}

// A tag change arrives as a user update, so check every server that has this member.
export async function handleTagChange(user) {
  for (const guild of user.client.guilds.cache.values()) {
    const member = guild.members.cache.get(user.id);
    if (member) await syncMember(member, await getServerTagConfig(user.client, guild.id));
  }
}

// Backup for changes that happened while the bot was offline or an event was missed.
export function startServerTagSweep(client) {
  const sweep = async () => {
    for (const guild of client.guilds.cache.values()) {
      await syncGuild(client, guild).catch(error => logger.warn(`Server tag check failed in ${guild.id}: ${error.message}`));
    }
  };
  void sweep();
  setInterval(sweep, 60 * 60 * 1000).unref();
}
