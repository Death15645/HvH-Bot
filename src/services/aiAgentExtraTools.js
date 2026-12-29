// Server settings, role order, emojis, invites, threads, voice and message tools.
import { PermissionFlagsBits } from 'discord.js';
import { isBotOwner } from '../config/bot.js';

const str = description => ({ type: 'string', description });
const int = description => ({ type: 'integer', description });
const bool = description => ({ type: 'boolean', description });
const list = description => ({ type: 'array', items: { type: 'string' }, description });
const tool = (name, description, properties, required) =>
  ({ type: 'function', name, description, strict: false, parameters: { type: 'object', properties, required, additionalProperties: false } });

export const EXTRA_TOOLS = [
  tool('edit_server', 'Rename the server, or set its icon from the image attached to the request.', { name: str('New server name'), use_attached_icon: bool('Set icon') }, []),
  tool('edit_role_permissions', 'Add or remove permissions on a role. Use "everyone" for @everyone. Names like ViewChannel, ManageMessages.', { role_id: str('Role ID or everyone'), add: list('To grant'), remove: list('To revoke') }, ['role_id']),
  tool('move_role', 'Change one role position (higher number is higher).', { role_id: str('Role ID'), position: int('Position') }, ['role_id', 'position']),
  tool('move_channel', 'Change one channel position within its category.', { channel_id: str('Channel ID'), position: int('0 is top') }, ['channel_id', 'position']),
  tool('sync_channel', 'Sync one channel permissions with its category.', { channel_id: str('Channel ID') }, ['channel_id']),
  tool('create_emoji', 'Create an emoji from the attached image.', { name: str('Emoji name') }, ['name']),
  tool('edit_emoji', 'Rename an emoji.', { emoji_id: str('Emoji ID'), name: str('New name') }, ['emoji_id', 'name']),
  tool('delete_emoji', 'Delete one emoji.', { emoji_id: str('Emoji ID') }, ['emoji_id']),
  tool('create_invite', 'Create an invite link.', { channel_id: str('Channel ID'), max_uses: int('0 is unlimited'), hours: int('0 to 168, 0 never expires') }, ['channel_id']),
  tool('create_thread', 'Create a public thread.', { channel_id: str('Channel ID'), name: str('Thread name') }, ['channel_id', 'name']),
  tool('edit_thread', 'Rename, archive or lock a thread.', { thread_id: str('Thread ID'), name: str('New name'), archived: bool('Archived'), locked: bool('Locked') }, ['thread_id']),
  tool('delete_thread', 'Delete one thread.', { thread_id: str('Thread ID') }, ['thread_id']),
  tool('voice_member', 'Move, disconnect, mute or deafen one member who is in voice.', { user_id: str('User ID'), action: { type: 'string', enum: ['move', 'disconnect', 'mute', 'unmute', 'deafen', 'undeafen'] }, channel_id: str('Target voice channel for move') }, ['user_id', 'action']),
  tool('message_action', 'Pin, unpin or delete one message.', { channel_id: str('Channel ID'), message_id: str('Message ID'), action: { type: 'string', enum: ['pin', 'unpin', 'delete'] } }, ['channel_id', 'message_id', 'action'])
];

const WHY = 'AI request';
const DANGEROUS = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'BanMembers', 'KickMembers', 'ModerateMembers', 'MentionEveryone', 'ManageMessages'];

async function channelOf(ctx, id) {
  const channel = await ctx.guild.channels.fetch(String(id)).catch(() => null);
  if (!channel || channel.guildId !== ctx.guild.id) throw new Error('Channel not found in this server.');
  return channel;
}
const threadOf = async (ctx, id) => {
  const thread = await channelOf(ctx, id);
  if (!thread.isThread()) throw new Error('That is not a thread.');
  return thread;
};
async function roleOf(ctx, id, everyone = false) {
  const role = await ctx.guild.roles.fetch(id === 'everyone' ? ctx.guild.id : String(id)).catch(() => null);
  if (!role || (!everyone && role.id === ctx.guild.id)) throw new Error('Role not found.');
  if (role.id !== ctx.guild.id && !role.editable) throw new Error('That role is managed or above my highest role.');
  return role;
}
const attachment = ctx => {
  const files = ctx.attachments?.length ? ctx.attachments : [...(ctx.source?.attachments?.values?.() || [])];
  const file = files.find(f => f?.contentType?.startsWith('image/')) || files[0];
  if (!file || !file.contentType?.startsWith('image/')) throw new Error('Attach an image to your request (use a mention, prefix message or the /ask file option).');
  return file.url;
};
const emojiOf = async (ctx, id) => {
  const emoji = await ctx.guild.emojis.fetch(String(id)).catch(() => null);
  if (!emoji) throw new Error('Emoji not found.');
  return emoji;
};

export const extraActions = {
  async edit_server(ctx, a) {
    if (!a.name && !a.use_attached_icon) throw new Error('Nothing to change.');
    if (a.name) await ctx.guild.setName(String(a.name).slice(0, 100), WHY);
    if (a.use_attached_icon) await ctx.guild.setIcon(attachment(ctx), WHY);
    return 'Server updated.';
  },
  async edit_role_permissions(ctx, a) {
    const role = await roleOf(ctx, a.role_id, true);
    const add = a.add || [];
    const remove = a.remove || [];
    if ([...add, ...remove].some(flag => PermissionFlagsBits[flag] === undefined)) throw new Error('Unknown permission name.');
    if (role.id === ctx.guild.id && add.some(flag => DANGEROUS.includes(flag))) throw new Error('I never give @everyone powerful permissions.');
    const next = new Set([...role.permissions.toArray(), ...add]);
    remove.forEach(flag => next.delete(flag));
    await role.setPermissions([...next], WHY);
    return 'Role permissions updated.';
  },
  async move_role(ctx, a) { await (await roleOf(ctx, a.role_id)).setPosition(Math.max(1, Math.trunc(a.position)), { reason: WHY }); return 'Role moved.'; },
  async move_channel(ctx, a) { await (await channelOf(ctx, a.channel_id)).setPosition(Math.max(0, Math.trunc(a.position)), { reason: WHY }); return 'Channel moved.'; },
  async sync_channel(ctx, a) { await (await channelOf(ctx, a.channel_id)).lockPermissions(); return 'Permissions synced.'; },
  async create_emoji(ctx, a) { const emoji = await ctx.guild.emojis.create({ attachment: attachment(ctx), name: a.name, reason: WHY }); return { created: emoji.id }; },
  async edit_emoji(ctx, a) { await (await emojiOf(ctx, a.emoji_id)).setName(a.name, WHY); return 'Emoji renamed.'; },
  async delete_emoji(ctx, a) { await (await emojiOf(ctx, a.emoji_id)).delete(WHY); return 'Emoji deleted.'; },
  async create_invite(ctx, a) {
    const invite = await ctx.guild.invites.create((await channelOf(ctx, a.channel_id)).id,
      { maxUses: Math.min(100, Math.max(0, a.max_uses || 0)), maxAge: Math.min(168, Math.max(0, a.hours ?? 24)) * 3600, unique: true, reason: WHY });
    return { url: invite.url };
  },
  async create_thread(ctx, a) { const thread = await (await channelOf(ctx, a.channel_id)).threads.create({ name: a.name, reason: WHY }); return { created: thread.id }; },
  async edit_thread(ctx, a) {
    const thread = await threadOf(ctx, a.thread_id);
    await thread.edit({ name: a.name || undefined, archived: a.archived, locked: a.locked, reason: WHY });
    return 'Thread updated.';
  },
  async delete_thread(ctx, a) { await (await threadOf(ctx, a.thread_id)).delete(WHY); return 'Thread deleted.'; },
  async voice_member(ctx, a) {
    const member = await ctx.guild.members.fetch({ user: String(a.user_id), force: true });
    if (!member.voice.channelId) throw new Error('That member is not in a voice channel.');
    if (a.action === 'move') {
      const target = await channelOf(ctx, a.channel_id);
      if (ctx.member.id !== ctx.guild.ownerId && !isBotOwner(ctx.member.id) && !ctx.member.permissionsIn(target).has(PermissionFlagsBits.Connect)) throw new Error('You cannot connect to that channel.');
      await member.voice.setChannel(target, WHY);
    } else if (a.action === 'disconnect') await member.voice.disconnect(WHY);
    else if (a.action.endsWith('mute')) await member.voice.setMute(a.action === 'mute', WHY);
    else await member.voice.setDeaf(a.action === 'deafen', WHY);
    return 'Voice state updated.';
  },
  async message_action(ctx, a) {
    const message = await (await channelOf(ctx, a.channel_id)).messages.fetch(String(a.message_id));
    await message[a.action](); // pin, unpin or delete
    return 'Done.';
  }
};
