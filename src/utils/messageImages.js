import { EmbedBuilder } from 'discord.js';

export function isImage(file) {
  return Boolean(file && (/^image\/(png|jpeg|gif|webp)$/i.test(file.contentType || '') ||
    /\.(png|jpe?g|gif|webp)$/i.test(file.name || '')));
}
export function attachEmbedImages(embed, thumbnail, image) {
  const files = [];
  for (const [file, kind] of [[thumbnail, 'thumbnail'], [image, 'image']]) {
    if (!file) continue;
    const ext = (file.name || '').split('.').pop().toLowerCase();
    const safeExt = ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext) ? ext :
      ({ 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' })[file.contentType?.toLowerCase()] || 'png';
    const name = kind + '.' + safeExt;
    files.push({ attachment: file.url, name });
    if (embed && kind === 'thumbnail') embed.setThumbnail('attachment://' + name);
    if (embed && kind === 'image') embed.setImage('attachment://' + name);
  }
  return files;
}
export function findDiscordInvite(text) {
  return String(text).match(/https?:\/\/(?:www\.)?(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)([a-zA-Z0-9-]+)/i)?.[1] || null;
}
export async function buildInvitePreview(client, code) {
  const invite = await client.fetchInvite(code, { withCounts: true }).catch(() => null);
  if (!invite?.guild) return null;
  const guild = invite.guild;
  const embed = new EmbedBuilder().setTitle(guild.name).setURL('https://discord.gg/' + invite.code)
    .setColor(0x5865f2);
  if (guild.description) embed.setDescription(guild.description.slice(0, 4096));
  const icon = guild.iconURL?.({ size: 256 });
  const banner = guild.bannerURL?.({ size: 1024 });
  if (icon) embed.setThumbnail(icon);
  if (banner) embed.setImage(banner);
  const fields = [];
  if (typeof invite.memberCount === 'number') fields.push({ name: 'Members', value: String(invite.memberCount), inline: true });
  if (typeof invite.presenceCount === 'number') fields.push({ name: 'Online', value: String(invite.presenceCount), inline: true });
  if (fields.length) embed.addFields(fields);
  return embed;
}
