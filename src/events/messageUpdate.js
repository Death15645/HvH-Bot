import { checkAutoHide } from '../services/emergencyChannelPrivacy.js';
import { Events } from 'discord.js';
import { processAutomodMessage } from '../services/automodService.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';
import { formatLogLine } from '../utils/logging/logEmbeds.js';
import { normalizeAttachments, buildAttachmentLogFiles, attachmentSummaryLines } from '../utils/logging/attachmentLogs.js';
import { truncate, userLabel } from '../utils/logging/detailHelpers.js';
import {
  getCachedMessageForLogs,
  cacheMessageForLogs,
} from '../services/messageLogCache.js';

const MAX_LOGGED_EDIT_CONTENT_LENGTH = 512;

function attachmentSignature(attachments) {
  return normalizeAttachments(attachments)
    .map((att) => `${att.id}:${att.name}:${att.size}:${att.url}`)
    .join('|');
}

function sameAttachment(att, other) {
  return att.id === other.id || (att.name === other.name && att.size === other.size && att.url === other.url);
}

export default {
  name: Events.MessageUpdate,
  once: false,

  async execute(oldMessage, newMessage) {
    try {
      if (!newMessage.guild || newMessage.author?.bot) return;

      if (!oldMessage.partial) {
        void checkAutoHide(newMessage, newMessage.client, oldMessage)
          .catch(error => logger.error('AutoHide edit check failed', error));
      }

      const cached = getCachedMessageForLogs(newMessage.guild.id, newMessage.id);

      const oldContent = oldMessage.partial
        ? (cached?.content ?? null)
        : (oldMessage.content ?? '');
      const newContent = newMessage.content ?? '';
      const contentChanged = oldContent !== newContent;

      const oldAttachments = oldMessage.partial || !oldMessage.attachments
        ? (cached?.attachments || [])
        : normalizeAttachments(oldMessage.attachments);
      const newAttachments = normalizeAttachments(newMessage.attachments);
      const oldAttachmentSignature = attachmentSignature(oldAttachments);
      const newAttachmentSignature = attachmentSignature(newAttachments);
      const attachmentsChanged = oldAttachmentSignature !== newAttachmentSignature;

      const pollFinalized = Boolean(
        newMessage.poll?.resultsFinalized
        && !oldMessage.poll?.resultsFinalized,
      );

      if (pollFinalized) {
        void logPollEnded(newMessage, newMessage.client)
          .catch(error => logger.debug('Poll end log failed: ' + error.message));
      }

      if (!contentChanged && !attachmentsChanged && !pollFinalized) {
        if (!oldMessage.partial && oldMessage.content === newMessage.content) {
          // Keep the cache fresh for embed or pin changes.
          cacheMessageForLogs(newMessage);
        }
        return;
      }

      if (contentChanged) {
        void processAutomodMessage(newMessage, newMessage.client, { edited: true });
      }

      if (!contentChanged && !attachmentsChanged) {
        cacheMessageForLogs(newMessage);
        return;
      }

      const channelId = newMessage.channelId ?? newMessage.channel?.id ?? null;
      const metaLines = [
        formatLogLine('Channel', newMessage.channel ? `${newMessage.channel.name} ${newMessage.channel.toString()}` : (channelId ? `<#${channelId}>` : 'Unknown')),
        formatLogLine('Message ID', `\`${newMessage.id}\``),
        formatLogLine('Message author', userLabel(newMessage.author)),
        formatLogLine('Message created', `<t:${Math.floor((newMessage.createdTimestamp || Date.now()) / 1000)}:R>`),
      ];

      const removedAttachments = oldAttachments.filter((att) => !newAttachments.some((other) => sameAttachment(att, other)));
      const addedAttachments = newAttachments.filter((att) => !oldAttachments.some((other) => sameAttachment(att, other)));

      if (removedAttachments.length > 0) {
        metaLines.push(`**Removed files:** ${removedAttachments.length}`);
        removedAttachments.forEach((att, index) => {
          const size = att.size ? ` (${att.size} bytes)` : '';
          const url = att.url ? ` — ${att.url}` : '';
          metaLines.push(`**Removed file ${index + 1}:** ${att.name}${size}${url}`);
        });
      }
      if (addedAttachments.length > 0) {
        metaLines.push(`**Added files:** ${addedAttachments.length}`);
      }

      const { files, lines: addedFileLines, imageRef } = await buildAttachmentLogFiles(addedAttachments);
      metaLines.push(...addedFileLines);

      if (addedAttachments.length === 0 && attachmentsChanged && newAttachments.length > 0) {
        metaLines.push(...attachmentSummaryLines(newAttachments));
      }

      const oldDisplay = oldContent === null
        ? '*(old content not available)*'
        : (oldContent ? truncate(oldContent, MAX_LOGGED_EDIT_CONTENT_LENGTH) : '*(empty message)*');
      const newDisplay = newContent ? truncate(newContent, MAX_LOGGED_EDIT_CONTENT_LENGTH) : '*(empty message)*';

      const fields = [];
      if (contentChanged) {
        fields.push(
          { name: 'Before', value: oldDisplay, inline: true },
          { name: 'After', value: newDisplay, inline: true },
        );
      }

      await logEvent({
        client: newMessage.client,
        guildId: newMessage.guild.id,
        eventType: EVENT_TYPES.MESSAGE_EDIT,
        attachments: files,
        data: {
          title: attachmentsChanged && !contentChanged ? 'Message file edited' : 'Message edited',
          lines: metaLines,
          quoted: true,
          fields,
          image: imageRef || undefined,
          userId: newMessage.author?.id,
          channelId: channelId ?? undefined,
        }
      });

      cacheMessageForLogs(newMessage);
    } catch (error) {
      logger.error('Error in messageUpdate event:', error);
    }
  }
};

async function logPollEnded(message, client) {
  const poll = message.poll;
  if (!poll) return;

  const answerLines = [...poll.answers.values()].map((answer, index) => {
    const emoji = answer.emoji?.toString?.() || '';
    const text = answer.text || emoji || `Answer ${index + 1}`;
    return `**${index + 1}.** ${text} — ${answer.voteCount ?? 0} vote(s)`;
  });

  await logEvent({
    client,
    guildId: message.guild.id,
    eventType: EVENT_TYPES.POLL_END,
    data: {
      title: 'Poll ended',
      lines: [
        formatLogLine('Author', userLabel(message.author)),
        formatLogLine('Channel', message.channel ? `${message.channel.name} ${message.channel}` : 'Unknown'),
        formatLogLine('Question', poll.question?.text || '(no question)'),
        ...answerLines,
      ],
      quoted: true,
      userId: message.author?.id,
      channelId: message.channelId,
    },
  });
}
