import { SlashCommandBuilder, MessageFlags } from 'discord.js';
import { setSubscription } from '../../services/dmSubscriptions.js';
import { InteractionHelper } from '../../utils/interactionHelper.js';

export default {
  data: new SlashCommandBuilder().setName('notifications').setDescription('Manage opt-in server DM announcements')
    .addSubcommand(s => s.setName('subscribe').setDescription('Opt in to server announcement DMs'))
    .addSubcommand(s => s.setName('unsubscribe').setDescription('Stop server announcement DMs'))
    .setDMPermission(false),
  category: 'core',
  async execute(interaction, _config, client) {
    if (!await InteractionHelper.safeDefer(interaction, { flags: MessageFlags.Ephemeral })) return;
    if (!interaction.guildId) return;
    const action = interaction.options.getSubcommand();
    if (!['subscribe', 'unsubscribe'].includes(action)) return;
    await setSubscription(client, interaction.guildId, interaction.user.id, action === 'subscribe');
    return InteractionHelper.safeEditReply(interaction, { content: action === 'subscribe'
      ? 'You opted in to server announcement DMs. Use /notifications unsubscribe to stop.'
      : 'You unsubscribed from server announcement DMs.' });
  }
};
