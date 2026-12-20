import { randomInt } from 'node:crypto';
import { Mutex } from '../utils/mutex.js';
import { logger } from '../utils/logger.js';
import { getEndedGiveaways } from '../utils/database.js';
import { getGuildGiveaways, saveGiveaway, deleteGiveaway } from '../utils/giveaways.js';
import { createGiveawayEmbed, createGiveawayButtons } from './giveawayService.js';

export const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

export function parseGiveawayDuration(input) {
  const match = String(input ?? '').trim().toLowerCase().match(/^(\d+)(s|m|h|d|w)$/);
  if (!match) throw new Error('Use a duration such as 30s, 5m, 2h, 3d or 1w.');
  const units = { s: 1000, m: 60000, h: 3600000, d: 86400000, w: 604800000 };
  const ms = Number(match[1]) * units[match[2]];
  if (!Number.isSafeInteger(ms) || ms < 1000 || ms > MAX_DURATION_MS) {
    throw new Error('Duration must be between 1 second and 30 days.');
  }
  return ms;
}

export function giveawayMessageId(input) {
  const text = String(input ?? '').trim();
  const id = text.match(/^(?:https:\/\/(?:\w+\.)?discord(?:app)?\.com\/channels\/\d+\/\d+\/)?(\d{17,20})$/)?.[1];
  if (!id) throw new Error('Provide a giveaway message ID or Discord message link.');
  return id;
}

export function pickGiveawayWinners(participants, count) {
  const pool = [...new Set(Array.isArray(participants) ? participants : [])];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, Math.max(0, count));
}

function locked(guildId, task) {
  return Mutex.runExclusive('giveaway-guild:' + guildId, task);
}

async function findGiveaway(client, guildId, messageId) {
  const list = await getGuildGiveaways(client, guildId);
  const giveaway = list.find(item => item.messageId === messageId);
  if (!giveaway) throw new Error('Giveaway not found in this server.');
  return giveaway;
}

async function persist(client, guildId, giveaway) {
  if (!await saveGiveaway(client, guildId, giveaway)) {
    throw new Error('Could not save the giveaway. Check the database connection.');
  }
}

export function giveawayIsOver(giveaway, now = Date.now()) {
  const end = Number(giveaway.endsAt || giveaway.endTime || 0);
  return Boolean(giveaway.ended || giveaway.isEnded || (end && now >= end));
}

async function fetchMessage(client, giveaway) {
  const channel = await client.channels.fetch(giveaway.channelId).catch(() => null);
  const message = channel?.messages?.fetch
    ? await channel.messages.fetch(giveaway.messageId).catch(() => null) : null;
  return { channel, message };
}

export async function createTimedGiveaway(client, guildId, channel, hostId, prize, winnerCount, duration) {
  const durationMs = parseGiveawayDuration(duration);
  if (!Number.isInteger(winnerCount) || winnerCount < 1 || winnerCount > 10) {
    throw new Error('Winner count must be between 1 and 10.');
  }
  prize = String(prize ?? '').trim();
  if (!prize || prize.length > 256) throw new Error('Prize must be 1 to 256 characters.');
  if (!channel || channel.guildId !== guildId || typeof channel.send !== 'function') {
    throw new Error('Choose a text channel in this server.');
  }
  return locked(guildId, async () => {
    const endsAt = Date.now() + durationMs;
    const giveaway = { guildId, channelId: channel.id, hostId, prize, winnerCount,
      participants: [], endsAt, endTime: endsAt, ended: false, isEnded: false,
      createdAt: new Date().toISOString() };
    const message = await channel.send({
      embeds: [createGiveawayEmbed(giveaway, 'active')],
      components: [createGiveawayButtons(false)],
      allowedMentions: { parse: [] }
    });
    giveaway.messageId = message.id;
    try { await persist(client, guildId, giveaway); }
    catch (error) { await message.delete().catch(() => {}); throw error; }
    return giveaway;
  });
}

export async function enterGiveaway(client, guildId, messageId, userId) {
  return locked(guildId, async () => {
    const giveaway = await findGiveaway(client, guildId, messageId);
    if (giveawayIsOver(giveaway)) throw new Error('This giveaway has ended.');
    const participants = Array.isArray(giveaway.participants) ? giveaway.participants : [];
    if (participants.includes(userId)) throw new Error('You have already entered.');
    giveaway.participants = [...participants, userId];
    await persist(client, guildId, giveaway);
    const { message } = await fetchMessage(client, giveaway);
    if (message) await message.edit({
      content: null, embeds: [createGiveawayEmbed(giveaway, 'active')],
      components: [createGiveawayButtons(false)], allowedMentions: { parse: [] }
    }).catch(error => logger.warn('Could not refresh giveaway:', error.message));
    return giveaway.participants.length;
  });
}

export async function finishTimedGiveaway(client, guildId, messageId, endedBy = null, automatic = false) {
  return locked(guildId, async () => {
    const giveaway = await findGiveaway(client, guildId, messageId);
    if (giveaway.ended || giveaway.isEnded) return null;
    if (automatic && !giveawayIsOver(giveaway)) return null;
    giveaway.winnerIds = pickGiveawayWinners(giveaway.participants, giveaway.winnerCount || 1);
    giveaway.ended = giveaway.isEnded = true;
    giveaway.endedAt = new Date().toISOString();
    giveaway.endedBy = endedBy;
    await persist(client, guildId, giveaway);
    const { channel, message } = await fetchMessage(client, giveaway);
    if (message) await message.edit({
      content: null, embeds: [createGiveawayEmbed(giveaway, 'ended', giveaway.winnerIds)],
      components: [createGiveawayButtons(true)], allowedMentions: { parse: [] }
    }).catch(error => logger.warn('Could not update ended giveaway:', error.message));
    if (channel?.send) {
      const mentions = giveaway.winnerIds.map(id => '<@' + id + '>').join(', ');
      const content = mentions
        ? '🎉 Congratulations ' + mentions + '! You won **' + giveaway.prize + '**.'
        : 'The giveaway for **' + giveaway.prize + '** ended with no entries.';
      await channel.send({ content, allowedMentions: { users: giveaway.winnerIds, parse: [] } })
        .catch(error => logger.warn('Could not announce giveaway:', error.message));
    }
    return giveaway;
  });
}

export async function rerollTimedGiveaway(client, guildId, messageId) {
  return locked(guildId, async () => {
    const giveaway = await findGiveaway(client, guildId, messageId);
    if (!giveaway.ended && !giveaway.isEnded) throw new Error('End the giveaway before rerolling.');
    if (!giveaway.participants?.length) throw new Error('There are no entries to reroll.');
    giveaway.winnerIds = pickGiveawayWinners(giveaway.participants, giveaway.winnerCount || 1);
    await persist(client, guildId, giveaway);
    const { channel, message } = await fetchMessage(client, giveaway);
    if (message) await message.edit({
      content: null, embeds: [createGiveawayEmbed(giveaway, 'reroll', giveaway.winnerIds)],
      components: [createGiveawayButtons(true)], allowedMentions: { parse: [] }
    }).catch(error => logger.warn('Could not refresh rerolled giveaway:', error.message));
    if (channel?.send) await channel.send({
      content: '🎉 New winner(s) for **' + giveaway.prize + '**: ' + giveaway.winnerIds.map(id => '<@' + id + '>').join(', '),
      allowedMentions: { users: giveaway.winnerIds, parse: [] }
    }).catch(error => logger.warn('Could not announce reroll:', error.message));
    return giveaway;
  });
}

export async function removeTimedGiveaway(client, guildId, messageId) {
  return locked(guildId, async () => {
    const giveaway = await findGiveaway(client, guildId, messageId);
    if (!await deleteGiveaway(client, guildId, messageId)) throw new Error('Could not delete giveaway.');
    const { message } = await fetchMessage(client, giveaway);
    if (message) await message.delete().catch(error => logger.warn('Could not delete giveaway message:', error.message));
  });
}

let checking = false;
export async function checkTimedGiveaways(client) {
  if (checking || !client.db) return;
  checking = true;
  try {
    const due = await getEndedGiveaways(client);
    for (const row of due) {
      if (!client.guilds.cache.has(row.guild_id)) continue;
      try { await finishTimedGiveaway(client, row.guild_id, row.message_id, null, true); }
      catch (error) { logger.error('Could not finish giveaway:', error); }
    }
  } catch (error) { logger.error('Giveaway check failed:', error); }
  finally { checking = false; }
}
