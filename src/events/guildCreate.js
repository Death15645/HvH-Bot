import { Events } from 'discord.js';
import { logger } from '../utils/logger.js';
import { getGuildConfig, setGuildConfig } from '../services/config/guildConfig.js';
import { registerGuildCommands } from '../handlers/loaders/commandLoader.js';

export default {
  name: Events.GuildCreate,
  async execute(guild, client) {
    try {
      logger.info('Bot joined guild', {
        event: 'guild.create',
        guildId: guild.id,
        guildName: guild.name,
        memberCount: guild.memberCount,
      });

      const config = await getGuildConfig(client, guild.id);
      await setGuildConfig(client, guild.id, config);
    } catch (error) {
      logger.error(`Error initializing guild ${guild?.id} on join:`, error);
    }
    await registerGuildCommands(client, guild.id, client.config?.bot?.clientId || client.user?.id)
      .catch((error) => logger.error(`Error registering commands in guild ${guild.id}:`, error));
  },
};
