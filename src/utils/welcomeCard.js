import { Resvg } from '@resvg/resvg-js';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const fontFiles = [
  require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf'),
  require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'),
];

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
  })[character]);
}

function fitLabel(value, maxCharacters) {
  const characters = [...String(value || '').replace(/[\u0000-\u001f\u007f]/g, '').trim()];
  if (characters.length <= maxCharacters) return characters.join('');
  return `${characters.slice(0, maxCharacters - 1).join('')}…`;
}

async function fetchAvatar(user) {
  try {
    const url = user.displayAvatarURL({ extension: 'png', size: 256, forceStatic: true });
    const response = await fetch(url, { signal: AbortSignal.timeout(4000), redirect: 'error' });
    if (!response.ok || Number(response.headers.get('content-length') || 0) > 2_000_000) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 2_000_000 || !bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return null;
    return bytes;
  } catch {
    return null;
  }
}

export function renderWelcomeCard({ username, serverName, memberCount, avatar = null }) {
  const name = fitLabel(username, 20) || 'Member';
  const server = fitLabel(serverName, 27) || 'Server';
  const title = escapeXml(`Welcome ${name}`);
  const subtitle = escapeXml(server);
  const number = escapeXml(Number.isFinite(Number(memberCount)) ? Number(memberCount).toLocaleString('en-US') : '—');
  const initials = escapeXml([...name][0]?.toLocaleUpperCase() || 'M');
  const avatarImage = avatar
    ? `<image x="188" y="78" width="104" height="104" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)" xlink:href="data:image/png;base64,${avatar.toString('base64')}" />`
    : `<text x="240" y="145" text-anchor="middle" font-family="DejaVu Sans" font-size="42" font-weight="bold" fill="#ffffff">${initials}</text>`;
  const titleSize = [...name].length > 15 ? 20 : 23;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="480" height="336" viewBox="0 0 480 336">
    <defs>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#2ad6de"/><stop offset="1" stop-color="#8071f3"/></linearGradient>
      <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#282d34"/><stop offset="1" stop-color="#1c2027"/></linearGradient>
      <clipPath id="avatarClip"><circle cx="240" cy="130" r="52"/></clipPath>
    </defs>
    <rect x="5" y="8" width="407" height="265" rx="38" fill="#1bbbc9"/>
    <rect x="68" y="62" width="407" height="266" rx="38" fill="url(#accent)"/>
    <rect x="18" y="21" width="444" height="294" rx="36" fill="url(#panel)" stroke="#404a57" stroke-width="1.5"/>
    <rect x="104" y="34" width="272" height="27" rx="8" fill="#343b45"/>
    <text x="240" y="52" text-anchor="middle" font-family="DejaVu Sans" font-size="12" font-weight="bold" fill="#e6edf5">MEMBER #${number}</text>
    <circle cx="240" cy="130" r="57" fill="url(#accent)"/>
    <circle cx="240" cy="130" r="54" fill="#e7f6fa"/>
    <circle cx="240" cy="130" r="52" fill="#415269"/>
    ${avatarImage}
    <text x="240" y="225" text-anchor="middle" font-family="DejaVu Sans" font-size="${titleSize}" font-weight="bold" fill="#ffffff">${title}</text>
    <text x="240" y="248" text-anchor="middle" font-family="DejaVu Sans" font-size="13" fill="#aebac8">to</text>
    <text x="240" y="273" text-anchor="middle" font-family="DejaVu Sans" font-size="17" font-weight="bold" fill="#dbe7f2">${subtitle}</text>
    <rect x="221" y="291" width="38" height="3" rx="1.5" fill="url(#accent)"/>
  </svg>`;
  return new Resvg(svg, {
    fitTo: { mode: 'width', value: 320 },
    font: { loadSystemFonts: false, fontFiles, defaultFontFamily: 'DejaVu Sans' },
  }).render().asPng();
}

export async function createWelcomeCard(member) {
  const avatar = await fetchAvatar(member.user);
  return renderWelcomeCard({
    username: member.displayName || member.user.username,
    serverName: member.guild.name,
    memberCount: member.guild.memberCount,
    avatar,
  });
}
