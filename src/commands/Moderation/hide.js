import { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } from 'discord.js';
import { hideGuildChannels } from '../../services/emergencyChannelPrivacy.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';
import { successEmbed, warningEmbed, errorEmbed } from '../../utils/embeds.js';
import { isCommandAccessAllowed } from '../../services/commandRoleAccess.js';

export default {
  data: new SlashCommandBuilder().setName('hide').setDescription('Hide channels and protect new ones until unhide')
    .setDefaultMemberPermissions(PermissionFlagsBits.Administrator).setDMPermission(false),
  category: 'moderation',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    const reply = embed => InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
    if (!interaction.guild || (!interaction.member?.permissions?.has(PermissionFlagsBits.Administrator) && !isCommandAccessAllowed(_config, interaction.member, interaction.guildId, interaction.commandName)))
      return reply(errorEmbed('Permission Required', 'Administrator permission is required.'));
    try {
      const result = await hideGuildChannels(interaction.guild, client, interaction.user.id);
      return reply((result.failed ? warningEmbed : successEmbed)('Channel Hide Active',
        'Processed ' + result.changed + ' channel(s). New channels will also be hidden.' +
        (result.failed ? ' Failed: ' + result.failed + '. Check bot permissions and retry /hide.' : '') +
        ' Use /unhide to restore.'));
    } catch (error) { return reply(errorEmbed('Could Not Hide Channels', error.message)); }
  }
};
