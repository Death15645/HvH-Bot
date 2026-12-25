import { SlashCommandBuilder, PermissionFlagsBits, ChannelType, MessageFlags } from 'discord.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { replyUserError, ErrorTypes } from '../../utils/errorHandler.js';
import { isBotOwner } from '../../config/bot.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';
import {
  getAutoReactorConfig,
  setAutoReaction,
  removeAutoReaction,
} from '../../services/autoReactorService.js';

function canManage(interaction, config, guild) {
  const member = interaction.member;
  const userId = interaction.user.id;
  if (userId === guild.ownerId || isBotOwner(userId)) return true;
  if (member?.permissions?.has?.(PermissionFlagsBits.Administrator) === true) return true;
  return isCommandAccessAllowed(config, member, guild.id, interaction.commandName);
}

function checkEmoji(raw, guild, client) {
  const value = String(raw || '').trim();
  if (!value) return { error: 'Choose an emoji.' };

  const custom = value.match(/^<(a)?:([a-zA-Z0-9_]{2,32}):(\d{17,20})>$/);
  if (custom) {
    const id = custom[3];
    const found = guild.emojis.cache.get(id) || client.emojis.cache.get(id);
    if (!found) return { error: 'Use an emoji from this server that I can see.' };
    return { emoji: `<${custom[1] ? 'a' : ''}:${custom[2]}:${id}>` };
  }

  const hasEmoji = /[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Presentation}\u20E3]/u.test(value);
  if (!hasEmoji || /\s/.test(value)) {
    return { error: 'Choose one normal emoji or a custom server emoji.' };
  }
  const segments = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(value)];
  if (segments.length !== 1) return { error: 'Choose only one emoji.' };
  return { emoji: value };
}

export default {
  data: new SlashCommandBuilder()
    .setName('autoreactor')
    .setDescription('Automatically react with an emoji on messages in selected channels')
    .addSubcommand(s => s.setName('add').setDescription('Add or change the auto reaction for a channel')
      .addChannelOption(o => o.setName('channel').setDescription('Channel to auto react in').setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
      .addStringOption(o => o.setName('emoji').setDescription('Emoji to react with (for example 🔥)').setRequired(true)))
    .addSubcommand(s => s.setName('remove').setDescription('Remove the auto reaction from a channel')
      .addChannelOption(o => o.setName('channel').setDescription('Channel to remove auto reaction from').setRequired(true)
        .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)))
    .addSubcommand(s => s.setName('list').setDescription('Show all auto reaction channels'))
    .setDMPermission(false),
  category: 'Tools',
  async execute(interaction, config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const fail = (type, message) => replyUserError(interaction, { type, message });
    const { guild } = interaction;
    if (!guild) return fail(ErrorTypes.PERMISSION, 'Use this in a server.');

    const action = interaction.options.getSubcommand();

    if (action === 'list') {
      const settings = await getAutoReactorConfig(client, guild.id);
      const entries = Object.entries(settings.channels);
      if (!entries.length) {
        return InteractionHelper.safeEditReply(interaction, {
          content: 'Auto reactor is off. Add one with `/autoreactor add channel emoji`.',
          allowedMentions: { parse: [] },
        });
      }
      return InteractionHelper.safeEditReply(interaction, {
        content: `**Auto reactor channels:**\n${entries.map(([id, emoji]) => `<#${id}> → ${emoji}`).join('\n')}`,
        allowedMentions: { parse: [] },
      });
    }

    if (!canManage(interaction, config, guild)) {
      return fail(ErrorTypes.PERMISSION, 'Only admins and the server owner can manage auto reactions.');
    }

    const channel = interaction.options.getChannel('channel');
    if (!channel) return fail(ErrorTypes.USER_INPUT, 'Choose a text channel.');

    if (action === 'remove') {
      const { removed } = await removeAutoReaction(client, guild.id, channel.id);
      return InteractionHelper.safeEditReply(interaction, {
        content: removed ? `Auto reaction removed from <#${channel.id}>.` : `<#${channel.id}> has no auto reaction.`,
        allowedMentions: { parse: [] },
      });
    }

    if (![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
      return fail(ErrorTypes.USER_INPUT, 'Choose a normal text channel.');
    }
    const me = guild.members.me;
    const permissions = me ? channel.permissionsFor?.(me) : null;
    if (!permissions?.has?.([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.AddReactions])) {
      return fail(ErrorTypes.PERMISSION, `I need View Channel and Add Reactions permission in <#${channel.id}>.`);
    }

    const checked = checkEmoji(interaction.options.getString('emoji'), guild, client);
    if (checked.error) return fail(ErrorTypes.USER_INPUT, checked.error);

    await setAutoReaction(client, guild.id, channel.id, checked.emoji);
    return InteractionHelper.safeEditReply(interaction, {
      content: `Auto reaction set. I will react with ${checked.emoji} on every new message in <#${channel.id}>.`,
      allowedMentions: { parse: [] },
    });
  },
};
