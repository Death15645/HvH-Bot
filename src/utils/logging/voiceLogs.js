// voiceLogs.js — logs voice join, leave, move and state changes to the users channel.

import { logEvent, EVENT_TYPES } from '../../services/loggingService.js';
import { channelLabel, onOffLabel, userLabel } from './detailHelpers.js';

function stateChangeLines(oldState, newState) {
  const comparisons = [
    ['Server mute', oldState.serverMute, newState.serverMute],
    ['Server deafen', oldState.serverDeaf, newState.serverDeaf],
    ['Self mute', oldState.selfMute, newState.selfMute],
    ['Self deafen', oldState.selfDeaf, newState.selfDeaf],
    ['Camera', oldState.selfVideo, newState.selfVideo],
    ['Streaming', oldState.streaming, newState.streaming],
    ['Suppressed', oldState.suppress, newState.suppress],
  ];

  const lines = [];
  for (const [label, oldValue, newValue] of comparisons) {
    if (Boolean(oldValue) === Boolean(newValue)) continue;
    lines.push(`**${label}:** ${onOffLabel(Boolean(oldValue))} → ${onOffLabel(Boolean(newValue))}`);
  }
  return lines;
}

export async function logVoiceStateChange(oldState, newState, client) {
  try {
    const guild = newState?.guild ?? oldState?.guild ?? newState?.member?.guild ?? oldState?.member?.guild;
    if (!guild) return;

    const member = newState?.member ?? oldState?.member
      ?? guild.members?.cache?.get(newState?.id ?? oldState?.id ?? '');
    if (!member?.user || member.user.bot) return;

    const oldId = oldState?.channelId ?? oldState?.channel?.id ?? null;
    const newId = newState?.channelId ?? newState?.channel?.id ?? null;
    if (oldId === newId && !oldState && !newState) return;

    const oldChannel = oldState?.channel ?? (oldId ? guild.channels.cache.get(oldId) : null);
    const newChannel = newState?.channel ?? (newId ? guild.channels.cache.get(newId) : null);
    const states = stateChangeLines(oldState ?? {}, newState ?? {});
    const baseLines = [`**User:** ${userLabel(member.user)}`];

    if (!oldId && newId) {
      await logEvent({
        client,
        guildId: guild.id,
        eventType: EVENT_TYPES.VOICE_JOIN,
        data: {
          title: 'Voice channel joined',
          lines: [...baseLines, `**Channel:** ${channelLabel(newChannel || { id: newId })}`, ...states],
          quoted: true,
          thumbnail: member.user.displayAvatarURL({ dynamic: true }),
          userId: member.id,
          channelId: newId,
        },
      });
      return;
    }

    if (oldId && !newId) {
      await logEvent({
        client,
        guildId: guild.id,
        eventType: EVENT_TYPES.VOICE_LEAVE,
        data: {
          title: 'Voice channel left',
          lines: [...baseLines, `**Channel:** ${channelLabel(oldChannel || { id: oldId })}`],
          quoted: true,
          thumbnail: member.user.displayAvatarURL({ dynamic: true }),
          userId: member.id,
          channelId: oldId,
        },
      });
      return;
    }

    if (oldId && newId && oldId !== newId) {
      await logEvent({
        client,
        guildId: guild.id,
        eventType: EVENT_TYPES.VOICE_MOVE,
        data: {
          title: 'Moved to another voice channel',
          lines: [
            ...baseLines,
            `**From:** ${channelLabel(oldChannel || { id: oldId })}`,
            `**To:** ${channelLabel(newChannel || { id: newId })}`,
            ...states,
          ],
          quoted: true,
          thumbnail: member.user.displayAvatarURL({ dynamic: true }),
          userId: member.id,
          channelId: newId,
        },
      });
      return;
    }

    if (oldId && newId && states.length > 0) {
      await logEvent({
        client,
        guildId: guild.id,
        eventType: EVENT_TYPES.VOICE_STATE,
        data: {
          title: 'Voice state changed',
          lines: [...baseLines, `**Channel:** ${channelLabel(newChannel || { id: newId })}`, ...states],
          quoted: true,
          thumbnail: member.user.displayAvatarURL({ dynamic: true }),
          userId: member.id,
          channelId: newId,
        },
      });
    }
  } catch (error) {
    // Logging must never break the voice handler.
  }
}
