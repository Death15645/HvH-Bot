// auditLookup.js — finds a recent Discord audit log entry for attribution.

export async function findRecentAuditEntry(guild, { type, targetId = null, maxAgeMs = 20000, predicate = null } = {}) {
  try {
    if (!guild || !type) return null;
    const logs = await guild.fetchAuditLogs({ type, limit: 8 });
    const now = Date.now();

    for (const entry of logs.entries.values()) {
      if (!entry) continue;
      if (targetId && entry.targetId !== targetId) continue;
      if (now - entry.createdTimestamp > maxAgeMs) continue;
      if (predicate && !predicate(entry)) continue;
      return entry;
    }
  } catch {
    return null;
  }

  return null;
}

export function executorLabel(entry) {
  if (!entry) return 'Unknown';
  if (entry.executor) {
    return `<@${entry.executor.id}> (${entry.executor.tag || entry.executor.username || 'Unknown'})`;
  }
  if (entry.executorId) {
    return `<@${entry.executorId}>`;
  }
  return 'Unknown';
}

export function isBotExecutor(entry, client) {
  return Boolean(entry?.executorId && client?.user && entry.executorId === client.user.id);
}
