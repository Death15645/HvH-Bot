import { MessagePayload, Events } from 'discord.js';
const installed = Symbol.for('hvh.botRoleEmbedColor');
export function installBotRoleEmbedColor(client) {
  if (!MessagePayload.prototype[installed]) {
    const resolveBody = MessagePayload.prototype.resolveBody;
    MessagePayload.prototype.resolveBody = function (...args) {
      const result = resolveBody.apply(this, args);
      const target = this.target;
      const guild = target.guild || target.channel?.guild ||
        target.client?.guilds?.cache.get(target.guildId) ||
        target.client?.guilds?.cache.get(target.botRoleGuildId) ||
        target.client?.channels?.cache.get(target.channelId)?.guild;
      const color = guild?.members?.me?.roles?.color?.color;
      if (guild && Array.isArray(this.body?.embeds)) {
        this.body.embeds = this.body.embeds.map(embed => {
          if (!embed) return embed;
          const updated = { ...embed };
          if (color) updated.color = color;
          else delete updated.color;
          return updated;
        });
      }
      return result;
    };
    MessagePayload.prototype[installed] = true;
  }
  client.prependListener(Events.InteractionCreate, interaction => {
    if (interaction.guildId && interaction.webhook) {
      interaction.webhook.botRoleGuildId = interaction.guildId;
    }
  });
}
