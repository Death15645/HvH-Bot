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
  const name = fitLabel(username, 23) || 'Member';
  const server = fitLabel(serverName, 30) || 'Server';
  const number = Number.isFinite(Number(memberCount)) ? Number(memberCount).toLocaleString('en-US') : '—';
  const initials = escapeXml([...name][0]?.toLocaleUpperCase() || 'M');
  const avatarImage = avatar
    ? `<image x="267" y="76" width="106" height="106" preserveAspectRatio="xMidYMid slice" clip-path="url(#avatarClip)" xlink:href="data:image/png;base64,${avatar.toString('base64')}" />`
    : `<text x="320" y="145" text-anchor="middle" font-family="DejaVu Sans" font-size="42" font-weight="bold" fill="#ffffff">${initials}</text>`;
  const words = server.split(/\s+/);
  const serverFirst = escapeXml(words.shift() || 'Server');
  const serverRest = escapeXml(words.length ? ' ' + words.join(' ') : '');
  const nameSize = Math.min(32, Math.floor(460 / Math.max(10, [...name].length + 8) * 1.55));
  const serverSize = Math.min(28, Math.floor(460 / Math.max(12, [...server].length) * 1.55));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="640" height="300" viewBox="0 0 640 300">
    <defs>
      <linearGradient id="border" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#00e5f2"/><stop offset="1" stop-color="#159cff"/></linearGradient>
      <linearGradient id="panel" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#10212c"/><stop offset=".24" stop-color="#10161d"/><stop offset=".76" stop-color="#10161d"/><stop offset="1" stop-color="#10212c"/></linearGradient>
      <linearGradient id="line" gradientUnits="userSpaceOnUse" x1="66" y1="280" x2="574" y2="280"><stop stop-color="#00dff0" stop-opacity="0"/><stop offset=".5" stop-color="#00dff0"/><stop offset="1" stop-color="#00dff0" stop-opacity="0"/></linearGradient>
      <clipPath id="avatarClip"><circle cx="320" cy="129" r="53"/></clipPath>
    </defs>
    <rect x="3" y="3" width="634" height="294" rx="38" fill="url(#panel)" stroke="url(#border)" stroke-width="4"/>
    <path d="M 37 9 Q 8 18 8 46 L 8 254 Q 8 280 32 289" fill="none" stroke="#00d9f3" stroke-width="5" stroke-linecap="round"/>
    <rect x="169" y="18" width="302" height="36" rx="18" fill="#19252f"/>
    <text x="320" y="42" text-anchor="middle" font-family="DejaVu Sans" font-size="17" font-weight="bold" fill="#cbd7e5">MEMBER #${escapeXml(number)}</text>
    <circle cx="320" cy="129" r="58" fill="url(#border)"/>
    <circle cx="320" cy="129" r="53" fill="#273c50"/>
    ${avatarImage}
    <text x="320" y="220" text-anchor="middle" font-family="DejaVu Sans" font-size="${nameSize}" font-weight="bold" fill="#e9edf2">Welcome <tspan fill="#00e3f0">${escapeXml(name)}</tspan></text>
    <text x="320" y="257" text-anchor="middle" font-family="DejaVu Sans" font-size="${serverSize}" font-weight="bold" fill="#e9edf2"><tspan fill="#9da8b5">to </tspan><tspan fill="#00e3f0">${serverFirst}</tspan><tspan>${serverRest}</tspan></text>
    <path d="M 66 280 H 306 M 334 280 H 574" stroke="url(#line)" stroke-width="1.5"/>
    <rect x="314" y="274" width="12" height="12" rx="2" transform="rotate(45 320 280)" fill="#00dff0"/>
  </svg>`;
  return new Resvg(svg, {
    fitTo: { mode: 'width', value: 420 },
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
