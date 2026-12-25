// pollVoteLog.js — shared logger for poll vote add and remove events.

import { logEvent, EVENT_TYPES } from '../../services/loggingService.js';
import { formatLogLine } from './logEmbeds.js';
import { userLabel } from './detailHelpers.js';
import { logger } from '../logger.js';

export async function logPollVote(pollAnswer, userId, client, added) {
  try {
    const poll = pollAnswer?.poll;
    const messageId = poll?.messageId ?? poll?.message?.id ?? null;
    const channelId = poll?.channelId ?? poll?.message?.channelId ?? null;
    const cachedChannel = channelId ? client.channels.cache.get(channelId) : null;
    const guildId = poll?.message?.guildId ?? poll?.channel?.guild?.id ?? poll?.channel?.guildId
      ?? cachedChannel?.guildId ?? cachedChannel?.guild?.id ?? null;

    if (!guildId || !channelId) return;

    const user = client.users.cache.get(userId) ?? await client.users.fetch(userId).catch(() => null);
    const emoji = pollAnswer?.emoji?.toString?.() || '';
    const answerText = pollAnswer?.text || emoji || `Answer ${pollAnswer?.id ?? '?'}`;

    const lines = [
      formatLogLine('User', user ? userLabel(user) : `<@${userId}>`),
      formatLogLine('Channel', `<#${channelId}>`),
      formatLogLine('Poll question', poll?.question?.text || '*(not available)*'),
      formatLogLine('Answer', answerText),
    ];
    if (messageId) {
      lines.push(formatLogLine('Poll message', `https://discord.com/channels/${guildId}/${channelId}/${messageId}`));
    }

    await logEvent({
      client,
      guildId,
      eventType: added ? EVENT_TYPES.POLL_VOTE_ADD : EVENT_TYPES.POLL_VOTE_REMOVE,
      data: {
        title: added ? 'Vote added to poll' : 'Vote removed from poll',
        lines,
        quoted: true,
        thumbnail: user?.displayAvatarURL?.({ dynamic: true }) || undefined,
        userId,
        channelId,
      },
    });
  } catch (error) {
    logger.debug('Poll vote log failed: ' + error.message);
  }
}
