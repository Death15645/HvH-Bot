import { SlashCommandBuilder, PermissionFlagsBits } from 'discord.js';
import { successEmbed, warningEmbed, errorEmbed } from '../../utils/embeds.js';
import { unhideGuildChannels } from '../../services/emergencyChannelPrivacy.js';

export default {
  data: new SlashCommandBuilder()
    .setName('unhide')
    .setDescription('Restore channel visibility saved by /hide')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
  category: 'moderation',

  async execute(interaction, config, client) {
    if (!interaction.guild) {
      return interaction.reply({ embeds: [errorEmbed('Server Only', 'This command can only be used in a server.')] });
    }

    try {
      const result = await unhideGuildChannels(
        interaction.guild,
        client,
        `${interaction.user.tag} (${interaction.user.id})`,
      );

      if (result.nothingToRestore) {
        return interaction.reply({ embeds: [warningEmbed('Nothing to Restore', 'There is no saved `/hide` snapshot for this server.')] });
      }

      const title = result.failed ? 'Visibility Partially Restored' : 'Channels Restored';
      const description = `Restored visibility in ${result.restored} channel(s) to the state saved before `/hide`.${result.failed ? `\n${result.failed} channel(s) could not be restored. The saved snapshot remains so you can retry.` : ''}`;
      return interaction.reply({ embeds: [(result.failed ? warningEmbed : successEmbed)(title, description)] });
    } catch (error) {
      return interaction.reply({ embeds: [errorEmbed('Could Not Restore Channels', error.message)] });
    }
  },
};
