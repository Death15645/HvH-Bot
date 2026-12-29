// What each AI tool needs. Enforced in code so the model cannot talk its way past it.
import { PermissionFlagsBits } from 'discord.js';
import { isAiOwner } from './aiRoleAccess.js';
import { isBotOwner } from '../config/bot.js';

export const isOwner = ctx => isAiOwner(ctx.member) || isBotOwner(ctx.member?.id || ctx.member?.user?.id);
export const isMaster = ctx => isOwner(ctx) || (isAiOwner(ctx.member) && ctx.guild.ownerId === ctx.member.id);
const isGuildOwner = ctx => ctx.guild.ownerId === ctx.member.id;

// Anti-nuke: successful or attempted changes per user per server in 10 minutes.
const WINDOW_MS = 10 * 60 * 1000;
const LIMITS = {
  create: { owner: 5, user: 2, tools: ['create_channel', 'create_role', 'create_thread', 'create_emoji', 'create_invite'] },
  delete: { owner: 3, user: 2, tools: ['delete_channel', 'delete_role', 'delete_emoji', 'delete_thread', 'purge_messages'] },
  punish: { owner: 5, user: 2, tools: ['kick_member', 'ban_member', 'timeout_member', 'voice_member'] },
  roles: { owner: 5, user: 2, tools: ['member_role'] },
  overwrite: { owner: 10, user: 3, tools: ['set_channel_access', 'edit_role_permissions', 'sync_channel'] },
  message: { owner: 10, user: 3, tools: ['send_message'] },
  command: { owner: 10, user: 5, tools: ['run_command'] }
};
const history = new Map();

export function takeQuota(ctx, name) {
  const [group, limit] = Object.entries(LIMITS).find(([, l]) => l.tools.includes(name)) || ['other', { owner: 20, user: 6 }];
  const key = ctx.guild.id + ':' + ctx.member.id + ':' + group;
  const now = Date.now();
  const recent = (history.get(key) || []).filter(time => now - time < WINDOW_MS);
  if (recent.length >= (isMaster(ctx) ? limit.owner : limit.user)) throw new Error('Anti-nuke limit reached for this kind of action. Try again in a few minutes.');
  recent.push(now);
  history.set(key, recent);
}

// [permission, argument holding the channel it applies to]
const NEEDS = {
  create_channel: ['ManageChannels', 'category_id'], edit_channel: ['ManageChannels', 'channel_id'], delete_channel: ['ManageChannels', 'channel_id'],
  set_channel_access: ['ManageRoles', 'channel_id'], sync_channel: ['ManageRoles', 'channel_id'], move_channel: ['ManageChannels', 'channel_id'],
  create_role: ['ManageRoles'], edit_role: ['ManageRoles'], delete_role: ['ManageRoles'], member_role: ['ManageRoles'],
  edit_role_permissions: ['ManageRoles'], move_role: ['ManageRoles'],
  set_nickname: ['ManageNicknames'], timeout_member: ['ModerateMembers'], kick_member: ['KickMembers'], ban_member: ['BanMembers'], unban_member: ['BanMembers'],
  send_message: ['SendMessages', 'channel_id'], purge_messages: ['ManageMessages', 'channel_id'], message_action: ['ManageMessages', 'channel_id'],
  set_automod_rule: ['ManageGuild'], banned_word: ['ManageGuild'], set_autohide: ['Administrator'],
  edit_server: ['ManageGuild'], create_emoji: ['ManageGuildExpressions'], edit_emoji: ['ManageGuildExpressions'], delete_emoji: ['ManageGuildExpressions'],
  create_invite: ['CreateInstantInvite', 'channel_id'], create_thread: ['CreatePublicThreads', 'channel_id'],
  edit_thread: ['ManageThreads', 'thread_id'], delete_thread: ['ManageThreads', 'thread_id']
};
const VOICE = { move: 'MoveMembers', disconnect: 'MoveMembers', mute: 'MuteMembers', unmute: 'MuteMembers', deafen: 'DeafenMembers', undeafen: 'DeafenMembers' };

// Throws unless this user could do the same thing by hand in Discord.
export async function assertAllowed(ctx, name, args) {
  if (name === 'run_command' || isGuildOwner(ctx) || isOwner(ctx)) return; // Commands run their own checks as the user.
  const [permission, channelArg] = name === 'voice_member' ? [VOICE[args.action]] : NEEDS[name] || [];
  if (!permission) throw new Error('Only the server owner can do that.');
  const fetchChannel = async id => {
    const channel = await ctx.guild.channels.fetch(String(id)).catch(() => null);
    if (!channel) throw new Error('Channel not found.');
    return channel;
  };
  const channel = channelArg && args[channelArg] ? await fetchChannel(args[channelArg]) : null;
  const perms = channel ? ctx.member.permissionsIn(channel) : ctx.member.permissions;
  const need = flag => { if (!perms.has(PermissionFlagsBits[flag])) throw new Error('You do not have the ' + flag + ' permission for this.'); };
  if (channel) need('ViewChannel');
  need(permission);
  if (name === 'edit_channel' && args.category_id) {
    if (!ctx.member.permissionsIn(await fetchChannel(args.category_id)).has(PermissionFlagsBits.ManageChannels)) throw new Error('You cannot manage that category.');
  }
  if (name === 'set_channel_access') for (const [key, flag] of [['view', 'ViewChannel'], ['send', 'SendMessages'], ['connect', 'Connect']]) if (args[key]) need(flag);

  // Role and member hierarchy, the same rule Discord applies to people.
  const top = ctx.member.roles.highest.position;
  if (args.role_id && args.role_id !== 'everyone' && args.role_id !== ctx.guild.id) {
    const role = await ctx.guild.roles.fetch(String(args.role_id)).catch(() => null);
    if (!role || role.position >= top) throw new Error('That role is not below your highest role.');
  }
  if (name === 'move_role' && !(Number(args.position) < top)) throw new Error('You can only move roles below your highest role.');
  if (args.user_id && args.user_id !== ctx.member.id && name !== 'unban_member') {
    const target = await ctx.guild.members.fetch({ user: String(args.user_id), force: true }).catch(() => null);
    if (target && (target.id === ctx.guild.ownerId || target.roles.highest.position >= top)) throw new Error('That member is not below you in the role list.');
  }
  if (name === 'edit_role_permissions') for (const flag of [...(args.add || []), ...(args.remove || [])]) {
    if (flag === 'Administrator') throw new Error('Only the server owner can change Administrator.');
    need(flag);
  }
}
