// detailHelpers.js — shared formatting helpers for the category logs.

import { ChannelType } from 'discord.js';

export function userLabel(user) {
  if (!user) return 'Unknown user';
  const name = user.tag || user.username || user.displayName || user.name || 'Unknown';
  return `<@${user.id}> (${name})`;
}

export function memberLabel(member) {
  if (!member) return 'Unknown member';
  return userLabel(member.user ?? member);
}

export function channelLabel(channel) {
  if (!channel) return 'Unknown channel';
  const name = channel.name ? ` (${channel.name})` : '';
  return `<#${channel.id}>${name}`;
}

export function roleLabel(role) {
  if (!role) return 'Unknown role';
  const name = role.name ? ` (${role.name})` : '';
  return `<@&${role.id}>${name}`;
}

export function channelTypeLabel(type) {
  if (type === null || type === undefined) return 'Unknown';
  return ChannelType[type] || String(type);
}

export function boolLabel(value) {
  return value ? 'Yes' : 'No';
}

export function onOffLabel(value) {
  return value ? 'ON' : 'OFF';
}

export function formatBytes(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
  const size = value / (1024 ** index);
  return `${index === 0 ? Math.round(size) : size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`;
}

export function formatValue(value) {
  if (value === null || value === undefined || value === '') return '*(none)*';
  return String(value);
}

export function truncate(text, max = 900) {
  const str = String(text ?? '');
  if (str.length <= max) return str;
  return `${str.slice(0, max - 3)}...`;
}

export function diffFields(oldObj, newObj, specs) {
  const lines = [];

  for (const spec of specs) {
    const oldRaw = oldObj ? spec.get(oldObj) : undefined;
    const newRaw = newObj ? spec.get(newObj) : undefined;
    const oldText = spec.format ? spec.format(oldRaw) : formatValue(oldRaw);
    const newText = spec.format ? spec.format(newRaw) : formatValue(newRaw);
    if (oldText === newText) continue;
    lines.push(`**${spec.label}:** ${oldText} → ${newText}`);
  }

  return lines;
}

export function snapshotLines(obj, specs) {
  const lines = [];

  for (const spec of specs) {
    const raw = spec.get(obj);
    if (raw === undefined || raw === null || raw === '') continue;
    const text = spec.format ? spec.format(raw) : formatValue(raw);
    lines.push(`**${spec.label}:** ${text}`);
  }

  return lines;
}

export function permissionOverwriteSummary(channel) {
  const overwrites = channel?.permissionOverwrites?.cache;
  if (!overwrites) return '0';
  return String(overwrites.size);
}
