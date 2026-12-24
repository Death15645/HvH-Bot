import { Events } from 'discord.js';
import { handleAuditEntry } from '../services/antinukeService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildAuditLogEntryCreate,
  async execute(entry, guild, client) {
    try { await handleAuditEntry(entry, guild, client); }
    catch (error) { logger.error('Antinuke failed', error); }
  }
};
