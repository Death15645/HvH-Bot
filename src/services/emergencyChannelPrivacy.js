import { PermissionFlagsBits } from 'discord.js';
import { logger } from '../utils/logger.js';

const STATE_KEY_PREFIX = 'emergency_channel_visibility:';

function getStateKey(guildId) {
  return `${STATE_KEY_PREFIX}${guildId}`;
}

function readEveryoneViewState(channel, everyoneRoleId) {
  return readViewState(channel.permissionOverwrites.cache.get(everyoneRoleId));
}

function readViewState(overwrite) {
  if (overwrite?.allow.has(PermissionFlagsBits.ViewChannel)) return true;
  if (overwrite?.deny.has(PermissionFlagsBits.ViewChannel)) return false;
  return null;
}

async function getChannels(guild) {
  const fetched = await guild.channels.fetch();
  return [...fetched.values()].filter((channel) =>
    channel && !channel.isThread?.() && typeof channel.permissionOverwrites?.edit === 'function',
  );
}

async function resolveOverwriteTarget(guild, overwrite) {
  if (overwrite.type === 0) {
    return guild.roles.cache.get(overwrite.id)
      ?? await guild.roles.fetch(overwrite.id).catch(() => null);
  }
  const member = guild.members.cache.get(overwrite.id)
    ?? await guild.members.fetch(overwrite.id).catch(() => null);
  return member?.user ?? null;
}

function requirePersistentDatabase(client) {
  if (!client.db || typeof client.db.get !== 'function' || typeof client.db.set !== 'function') {
    throw new Error('The database is unavailable, so channel visibility cannot be safely saved.');
  }
  if (client.db.isDegraded?.()) {
    throw new Error('PostgreSQL is unavailable. Restore the database connection before using this command.');
  }
}

export async function hideGuildChannels(guild, client, actorLabel) {
  requirePersistentDatabase(client);
  const key = getStateKey(guild.id);
  const existing = await client.db.get(key, null);
  if (existing?.channels?.length) {
    return { alreadyHidden: true, changed: 0, failed: 0 };
  }

  const everyone = guild.roles.everyone;
  const channels = await getChannels(guild);
  const snapshot = {
    version: 1,
    guildId: guild.id,
    createdAt: new Date().toISOString(),
    channels: channels.map((channel) => ({
      id: channel.id,
      everyoneView: readEveryoneViewState(channel, everyone.id),
      overwrites: [...channel.permissionOverwrites.cache.values()].map((overwrite) => ({
        id: overwrite.id,
        type: overwrite.type,
        view: readViewState(overwrite),
      })),
    })),
  };

  if (snapshot.channels.length === 0) {
    throw new Error('No channels with editable permission overwrites were found.');
  }

  // Persist the exact prior @everyone view setting before changing any channel.
  await client.db.set(key, snapshot);

  let changed = 0;
  const failures = [];
  const savedByChannel = new Map(snapshot.channels.map((saved) => [saved.id, saved]));
  for (const channel of channels) {
    try {
      await channel.permissionOverwrites.edit(everyone, { ViewChannel: false }, {
        reason: `Emergency channel hide by ${actorLabel}`,
      });
      // Role and member allows take precedence over @everyone's deny. Temporarily
      // deny visibility to those existing allow overwrites too.
      for (const overwrite of savedByChannel.get(channel.id).overwrites) {
        if (overwrite.id === everyone.id || overwrite.view !== true) continue;
        const target = await resolveOverwriteTarget(guild, overwrite);
        if (!target) throw new Error(`Could not resolve overwrite target ${overwrite.id}`);
        await channel.permissionOverwrites.edit(target, { ViewChannel: false }, `Emergency channel hide by ${actorLabel}`);
      }
      changed++;
    } catch (error) {
      failures.push(channel.id);
      logger.error(`Failed to hide channel ${channel.id} in guild ${guild.id}:`, error);
    }
  }

  return { alreadyHidden: false, changed, failed: failures.length, failures };
}

export async function unhideGuildChannels(guild, client, actorLabel) {
  requirePersistentDatabase(client);
  const key = getStateKey(guild.id);
  const snapshot = await client.db.get(key, null);
  if (!snapshot?.channels?.length) {
    return { nothingToRestore: true, restored: 0, failed: 0 };
  }

  const everyone = guild.roles.everyone;
  const channels = await getChannels(guild);
  const channelsById = new Map(channels.map((channel) => [channel.id, channel]));
  let restored = 0;
  const failures = [];

  for (const saved of snapshot.channels) {
    const channel = channelsById.get(saved.id);
    if (!channel) continue; // The channel was deleted while the emergency hide was active.

    try {
      await channel.permissionOverwrites.edit(everyone, { ViewChannel: saved.everyoneView }, {
        reason: `Restore channel visibility by ${actorLabel}`,
      });
      for (const overwrite of saved.overwrites || []) {
        if (overwrite.id === everyone.id) continue;
        const target = await resolveOverwriteTarget(guild, overwrite);
        if (!target) throw new Error(`Could not resolve overwrite target ${overwrite.id}`);
        await channel.permissionOverwrites.edit(target, { ViewChannel: overwrite.view }, `Restore channel visibility by ${actorLabel}`);
      }
      restored++;
    } catch (error) {
      failures.push(saved.id);
      logger.error(`Failed to restore channel ${saved.id} in guild ${guild.id}:`, error);
    }
  }

  if (failures.length === 0) {
    await client.db.delete(key);
  }

  return { nothingToRestore: false, restored, failed: failures.length, failures };
}
