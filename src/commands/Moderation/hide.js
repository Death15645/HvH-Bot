import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { successEmbed, warningEmbed, errorEmbed } from '../../utils/embeds.js';
import { hideGuildChannels } from '../../services/emergencyChannelPrivacy.js';

export default {
  data: new SlashCommandBuilder()
    .setName('hide')
    .setDescription('Temporarily hide all server channels from @everyone')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  category: 'moderation',

  async execute(interaction, config, client) {
    if (!interaction.guild) {
      return interaction.reply({ embeds: [errorEmbed('Server Only', 'This command can only be used in a server.')] });
    }

    try {
      const result = await hideGuildChannels(
        interaction.guild,
        client,
        `${interaction.user.tag} (${interaction.user.id})`,
      );

      if (result.alreadyHidden) {
        return interaction.reply({ embeds: [warningEmbed('Already Hidden', 'A saved visibility snapshot already exists. Use `/unhide` to restore the previous channel visibility.')] });
      }

      const title = result.failed ? 'Emergency Hide Partially Applied' : 'Channels Hidden';
      const description = `Hidden ${result.changed} channel(s) from @everyone.${result.failed ? `\n${result.failed} channel(s) could not be changed; run `/hide` again only after checking permissions, or use `/unhide` to restore what was saved.` : '\nUse `/unhide` to restore their previous visibility.'}`;
      return interaction.reply({ embeds: [(result.failed ? warningEmbed : successEmbed)(title, description)] });
    } catch (error) {
      return interaction.reply({ embeds: [errorEmbed('Could Not Hide Channels', error.message)] });
    }
  },
};
