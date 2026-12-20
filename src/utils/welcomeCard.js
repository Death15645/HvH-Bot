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

export function renderWelcomeCard({ username, memberCount, avatar = null }) {
  const name = fitLabel(username, 17) || 'Member';
  const title = escapeXml(name);
  const number = escapeXml(Number.isFinite(Number(memberCount)) ? Number(memberCount).toLocaleString('en-US') : '—');
  const initials = escapeXml([...name][0]?.toLocaleUpperCase() || 'M');
  const avatarImage = avatar
    ? `<image x="23" y="44" width="72" height="72" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)" xlink:href="data:image/png;base64,${avatar.toString('base64')}" />`
    : `<text x="59" y="89" text-anchor="middle" font-family="DejaVu Sans" font-size="30" font-weight="bold" fill="#ffffff">${initials}</text>`;
  const titleSize = [...name].length > 12 ? 15 : 19;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="360" height="160" viewBox="0 0 360 160">
    <defs>
      <linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#a8e6ff"/><stop offset="1" stop-color="#38a9ed"/></linearGradient>
      <clipPath id="avatarClip"><circle cx="59" cy="80" r="36"/></clipPath>
    </defs>
    <rect width="360" height="160" rx="18" fill="#242728"/>
    <circle cx="59" cy="80" r="41" fill="url(#sky)"/>
    <circle cx="59" cy="80" r="38" fill="#e4f5ff"/>
    <circle cx="59" cy="80" r="36" fill="#354655"/>
    ${avatarImage}
    <g font-family="DejaVu Sans">
      <text x="119" y="58" font-size="10" font-weight="bold" letter-spacing="2" fill="#83d5ff">WELCOME</text>
      <text x="119" y="85" font-size="${titleSize}" font-weight="bold" fill="#ffffff">${title}</text>
      <rect x="119" y="99" width="112" height="24" rx="6" fill="#373b3c"/>
      <text x="128" y="115" font-size="10" font-weight="bold" fill="#a8e6ff">#${number}</text>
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
    memberCount: member.guild.memberCount,
    avatar,
  });
}

