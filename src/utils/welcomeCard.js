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
  const name = fitLabel(username, 17) || 'Member';
  const server = fitLabel(serverName, 21) || 'Server';
  const title = escapeXml(name);
  const subtitle = escapeXml(server);
  const number = escapeXml(Number.isFinite(Number(memberCount)) ? Number(memberCount).toLocaleString('en-US') : '—');
  const initials = escapeXml([...name][0]?.toLocaleUpperCase() || 'M');
  const avatarImage = avatar
    ? `<image x="23" y="36" width="72" height="88" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)" xlink:href="data:image/png;base64,${avatar.toString('base64')}" />`
    : `<text x="59" y="89" text-anchor="middle" font-family="DejaVu Sans" font-size="30" font-weight="bold" fill="#ffffff">${initials}</text>`;
  const titleSize = [...name].length > 12 ? 15 : 19;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="360" height="160" viewBox="0 0 360 160">
    <defs>
      <linearGradient id="panel" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#202c39"/><stop offset="1" stop-color="#101922"/></linearGradient>
      <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#a8e6ff"/><stop offset="1" stop-color="#38a9ed"/></linearGradient>
      <clipPath id="avatarClip"><polygon points="59,36 95,57 95,103 59,124 23,103 23,57"/></clipPath>
      <clipPath id="panelClip"><rect x="1" y="1" width="358" height="158" rx="18"/></clipPath>
    </defs>
    <rect x="1" y="1" width="358" height="158" rx="18" fill="url(#panel)" stroke="#43505c"/>
    <g clip-path="url(#panelClip)" stroke="#8296a8" stroke-opacity=".12" stroke-width="1">
      <path d="M286 0 L360 74 M299 0 L373 74 M312 0 L386 74 M325 0 L399 74 M338 0 L412 74"/>
    </g>
    <rect x="0" y="34" width="3" height="92" rx="1.5" fill="url(#sky)"/>
    <polygon points="59,31 100,55 100,105 59,129 18,105 18,55" fill="url(#sky)"/>
    <polygon points="59,36 95,57 95,103 59,124 23,103 23,57" fill="#354655"/>
    ${avatarImage}
    <g font-family="DejaVu Sans">
      <text x="119" y="43" font-size="10" font-weight="bold" letter-spacing="2" fill="#83d5ff">WELCOME</text>
      <text x="119" y="72" font-size="${titleSize}" font-weight="bold" fill="#ffffff">${title}</text>
      <text x="119" y="94" font-size="12" fill="#b6c5d2">${subtitle}</text>
      <rect x="119" y="108" width="112" height="24" rx="6" fill="#30404d"/>
      <text x="128" y="124" font-size="10" font-weight="bold" fill="#a8e6ff">#${number}</text>
    </g>
  </svg>`;
  return new Resvg(svg, {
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

