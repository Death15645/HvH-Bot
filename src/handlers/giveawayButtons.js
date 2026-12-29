import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import { enterGiveaway, rerollTimedGiveaway } from '../services/giveawayManager.js';
import { getGuildGiveaways } from '../utils/giveaways.js';
import { isBotOwner } from '../config/bot.js';

function button(customId, action) {
  return {
    customId,
    async execute(interaction, client) {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      try {
        if (!interaction.guildId) throw new Error('This button only works in a server.');
        const id = interaction.message.id;
        let content;
        if (action === 'join') {
          await enterGiveaway(client, interaction.guildId, id, interaction.user.id);
          content = 'You entered the giveaway. Good luck!';
        } else if (action === 'reroll') {
          if (!isBotOwner(interaction.user?.id) && !interaction.member?.permissions?.has(PermissionFlagsBits.ManageGuild)) {
            throw new Error('You need Manage Server permission to reroll.');
          }
          await rerollTimedGiveaway(client, interaction.guildId, id);
          content = 'Winners rerolled.';
        } else {
          const list = await getGuildGiveaways(client, interaction.guildId);
          const giveaway = list.find(g => g.messageId === id);
          if (!giveaway || !(giveaway.ended || giveaway.isEnded)) throw new Error('Winners are not available yet.');
          content = giveaway.winnerIds?.length
            ? giveaway.winnerIds.map(userId => '<@' + userId + '>').join(', ')
            : 'No winners were selected.';
        }
        await interaction.editReply({ content, allowedMentions: { parse: [] } });
      } catch (error) {
        await interaction.editReply({ content: error.message, allowedMentions: { parse: [] } });
      }
    }
  };
}

export const giveawayJoinHandler = button('giveaway_join', 'join');
export const giveawayRerollHandler = button('giveaway_reroll', 'reroll');
export const giveawayViewHandler = button('giveaway_view', 'view');
