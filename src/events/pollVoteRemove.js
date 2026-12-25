import { Events } from 'discord.js';
import { logPollVote } from '../utils/logging/pollVoteLog.js';

export default {
  name: Events.MessagePollVoteRemove,
  once: false,

  async execute(pollAnswer, userId, client) {
    await logPollVote(pollAnswer, userId, client, false);
  },
};
