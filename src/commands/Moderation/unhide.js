import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { unhideGuildChannels } from '../../services/emergencyChannelPrivacy.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { successEmbed, warningEmbed, errorEmbed } from '../../utils/embeds.js';

export default {
  data: new SlashCommandBuilder().setName('unhide').setDescription('Restore visibility and disarm AutoHide')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator).setDMPermission(false),
  category: 'moderation',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const reply = embed => InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
    if (!interaction.guild || !interaction.member?.permissions?.has(PermissionFlagsBits.Administrator))
      return reply(errorEmbed('Permission Required', 'Administrator permission is required.'));
    try {
      const result = await unhideGuildChannels(interaction.guild, client, interaction.user.id);
      if (result.nothingToRestore) return reply(warningEmbed('AutoHide Disarmed', 'There was no saved hide snapshot to restore.'));
      return reply((result.failed ? warningEmbed : successEmbed)('Channel Visibility Restored',
        'Restored ' + result.restored + ' channel(s) and ' + result.restoredRoles + ' role(s). AutoHide is disarmed.' +
        (result.deletedIncident ? ' The incident channel was deleted.' : '') +
        (result.failed ? ' Recovery failures: ' + result.failed + '. The snapshot is retained; retry /unhide.' : '')));
    } catch (error) { return reply(errorEmbed('Could Not Restore Channels', error.message)); }
  }
};
