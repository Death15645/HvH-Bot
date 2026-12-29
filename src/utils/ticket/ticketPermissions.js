// ticketPermissions.js

import { PermissionFlagsBits } from 'discord.js';
import { getGuildConfig } from '../../services/config/guildConfig.js';
import { getTicketData } from '../database.js';
import { isBotOwner } from '../../config/bot.js';

export async function getTicketPermissionContext({ client, interaction }) {
  const guildId = interaction.guildId;
  const channelId = interaction.channelId || interaction.channel?.id;

  const [config, ticketData] = await Promise.all([
    getGuildConfig(client, guildId),
    getTicketData(guildId, channelId)
  ]);

  const isOwner = isBotOwner(interaction.user?.id || interaction.member?.id);
  const hasManageChannels = isOwner || Boolean(interaction.member?.permissions?.has(PermissionFlagsBits.ManageChannels));
  const staffRoleId = config.ticketStaffRoleId || null;
  const hasTicketStaffRole = isOwner || Boolean(staffRoleId && interaction.member?.roles?.cache?.has(staffRoleId));
  const isTicketCreator = Boolean(
    ticketData?.userId && String(ticketData.userId) === String(interaction.user.id),
  );

  return {
    config,
    ticketData,
    hasManageChannels,
    hasTicketStaffRole,
    isTicketCreator,
    canManageTicket: hasManageChannels || hasTicketStaffRole,
    canCloseTicket: hasManageChannels || hasTicketStaffRole || isTicketCreator,
  };
}