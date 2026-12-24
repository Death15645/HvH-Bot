import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { unhideGuildChannels } from '../../services/emergencyChannelPrivacy.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { successEmbed, warningEmbed, errorEmbed } from '../../utils/embeds.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';

export default {
  data: new SlashCommandBuilder().setName('unhide').setDescription('Restore channel visibility; keep AutoHide armed')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator).setDMPermission(false),
  category: 'moderation',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const reply = embed => InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
    if (!interaction.guild || (!interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) && !isCommandAccessAllowed(_config, interaction.member, interaction.guildId, interaction.commandName)))
      return reply(errorEmbed('Permission Required', 'Administrator permission is required.'));
    try {
      const result = await unhideGuildChannels(interaction.guild, client, interaction.user.id);
      if (result.nothingToRestore) return reply(warningEmbed('Nothing to Restore', 'There was no saved hide snapshot. AutoHide settings are unchanged.'));
      return reply((result.failed ? warningEmbed : successEmbed)('Channel Visibility Restored',
        'Restored ' + result.restored + ' channel(s). Punished users’ roles remain removed. AutoHide stays enabled if it was armed.' +
        (result.deletedIncident ? ' The incident channel was deleted.' : '') +
        (result.failed ? ' Recovery failures: ' + result.failed + '. The snapshot is retained; retry /unhide.' : '')));
    } catch (error) { return reply(errorEmbed('Could Not Restore Channels', error.message)); }
  }
};
