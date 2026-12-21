import { SlashCommandBuilder, ChannelType } from 'discord.js';
import { createEmbed } from '../../utils/embeds.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
  data: new SlashCommandBuilder().setName('serverinfo').setDescription('Show useful server statistics').setDMPermission(false),
  category: 'utility',
  async execute(interaction) {
    if (!await InteractionHelper.safeDefer(interaction)) return;
    const guild = interaction.guild;
    if (!guild) return;
    const channels = [...guild.channels.cache.values()];
    const count = types => channels.filter(c => types.includes(c.type)).length;
    const created = Math.floor(guild.createdAt.getTime() / 1000);
    const verification = ['None', 'Low', 'Medium', 'High', 'Highest'][guild.verificationLevel] || 'Unknown';
    const embed = createEmbed({
      title: 'Server Info: ' + guild.name,
      description: 'Server ID: ' + guild.id,
      fields: [
        { name: 'Members', value: String(guild.memberCount), inline: true },
        { name: 'Roles', value: String(guild.roles.cache.size), inline: true },
        { name: 'Created', value: '<t:' + created + ':D>', inline: true },
        { name: 'Text channels', value: String(count([ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum, ChannelType.GuildMedia])), inline: true },
        { name: 'Voice channels', value: String(count([ChannelType.GuildVoice, ChannelType.GuildStageVoice])), inline: true },
        { name: 'Categories', value: String(count([ChannelType.GuildCategory])), inline: true },
        { name: 'Boosts', value: 'Level ' + guild.premiumTier + ' · ' + (guild.premiumSubscriptionCount ?? 0) + ' boosts', inline: true },
        { name: 'Verification', value: verification, inline: true },
        { name: 'Server age', value: '<t:' + created + ':R>', inline: true }
      ]
    });
    const icon = guild.iconURL({ size: 256 });
    if (icon) embed.setThumbnail(icon);
    return InteractionHelper.safeEditReply(interaction, { embeds: [embed] });
  }
};
