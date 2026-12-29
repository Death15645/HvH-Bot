import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } from 'discord.js';
import { InteractionHelper } from './interactionHelper.js';
import { isCommandAccessAllowed } from '../services/commandRoleAccess.js';
import { isBotOwner } from '../config/bot.js';
import { getGuildGiveaways } from './giveaways.js';
import {
  createTimedGiveaway, finishTimedGiveaway, rerollTimedGiveaway,
  removeTimedGiveaway, giveawayMessageId, giveawayIsOver
} from '../services/giveawayManager.js';

const descriptions = {
  gcreate: 'Start a timed giveaway',
  gend: 'End a giveaway and pick winners',
  greroll: 'Pick new winners for an ended giveaway',
  gdelete: 'Delete a giveaway and its message',
  glist: 'List active giveaways'
};

export function giveawayCommand(name) {
  const data = new SlashCommandBuilder().setName(name).setDescription(descriptions[name])
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild).setDMPermission(false);
  if (name === 'gcreate') {
    data.addStringOption(o => o.setName('duration').setDescription('For example 30s, 5m, 2h or 3d').setRequired(true))
      .addIntegerOption(o => o.setName('winners').setDescription('Number of winners').setMinValue(1).setMaxValue(10).setRequired(true))
      .addStringOption(o => o.setName('prize').setDescription('Prize name').setMaxLength(256).setRequired(true))
      .addChannelOption(o => o.setName('channel').setDescription('Where to post the giveaway').addChannelTypes(ChannelType.GuildText).setRequired(false));
  } else if (name !== 'glist') {
    data.addStringOption(o => o.setName('messageid').setDescription('Giveaway message ID or link').setRequired(true));
  }
  return {
    data,
    async execute(interaction, config) {
      await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral });
      let content;
      try {
        if (!interaction.inGuild() || (!isBotOwner(interaction.user?.id) &&
            !interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild) &&
            !isCommandAccessAllowed(config, interaction.member, interaction.guildId, interaction.commandName))) {
          throw new Error('You need Manage Server permission, or a role allowed with Command Access, to use giveaway commands.');
        }
        if (name === 'gcreate') {
          let channel = interaction._isPrefixCommand
            ? interaction.options.getString('channel') : interaction.options.getChannel('channel');
          if (interaction._isPrefixCommand && channel) {
            const id = String(channel).match(/^(?:<#)?(\d+)>?$/)?.[1];
            channel = id ? await interaction.guild.channels.fetch(id).catch(() => null) : null;
            if (!channel) throw new Error('Provide a valid channel mention or ID.');
          }
          channel ||= interaction.channel;
          const giveaway = await createTimedGiveaway(
            interaction.client, interaction.guildId, channel, interaction.user.id,
            interaction.options.getString('prize'), interaction.options.getInteger('winners'),
            interaction.options.getString('duration')
          );
          content = 'Giveaway started. Message ID: ' + giveaway.messageId +
            '\nEnds <t:' + Math.floor(giveaway.endsAt / 1000) + ':R>.';
        } else if (name === 'glist') {
          const list = (await getGuildGiveaways(interaction.client, interaction.guildId))
            .filter(g => !giveawayIsOver(g)).slice(0, 20);
          content = list.length ? list.map(g => '**' + g.prize + '** · ' + g.messageId +
            (g.endsAt || g.endTime ? ' · <t:' + Math.floor((g.endsAt || g.endTime) / 1000) + ':R>' : ' · Manual'))
            .join('\n').slice(0, 1900) : 'No active giveaways.';
        } else {
          const id = giveawayMessageId(interaction.options.getString('messageid'));
          if (name === 'gend') {
            const result = await finishTimedGiveaway(interaction.client, interaction.guildId, id, interaction.user.id);
            content = result ? 'Giveaway ended.' : 'This giveaway has already ended.';
          } else if (name === 'greroll') {
            await rerollTimedGiveaway(interaction.client, interaction.guildId, id);
            content = 'Winners rerolled.';
          } else {
            await removeTimedGiveaway(interaction.client, interaction.guildId, id);
            content = 'Giveaway deleted.';
          }
        }
      } catch (error) {
        content = 'Giveaway error: ' + error.message;
      }
      await InteractionHelper.safeReply(interaction, { content, allowedMentions: { parse: [] }, flags: MessageFlags.Ephemeral });
    }
  };
}
