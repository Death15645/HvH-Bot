// Credited developer. Also the default AI owner (see aiRoleAccess.js).
export const BOT_DEVELOPER_ID = '1445634083949510688';

export function getIdentityAnswer(question, guild) {
  const text = String(question || '').toLowerCase().replace(/['’]/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text || /^how (do|can|to|does|would|should)\b/.test(text)) return null;
  const identity =
    /\b(bot|server|guild|your|this bot)\s+(?:s\s+)?(owner|developer|dev|creator|maker)\b/.test(text) ||
    /\bwho (?:is |s )?(?:the |your )?(?:owner|developer|dev|creator|maker)(?:\b|$)/.test(text) ||
    /\bwho (?:owns|created|made|built|developed) (?:you|this bot|the bot|the server|this server)\b/.test(text) ||
    /\b(?:owner|developer|creator) of (?:this |the )?(?:bot|server|guild)\b/.test(text);
  if (!identity) return null;
  const server = /\b(server|guild)\b/.test(text);
  const developer = '<@' + BOT_DEVELOPER_ID + '>';
  let answer = '⚡ **Architect identified.**\nMy developer and bot owner is ' + developer + '. The mind behind this system. 🤖';
  if (server) {
    const ownerId = guild?.ownerId;
    if (!ownerId) return { text: 'Ask me that inside a server.' };
    return {
      text: '🌐 **Server owner profile.**\n<@' + ownerId + '> is the owner of this server' + (ownerId === BOT_DEVELOPER_ID ? ' and my developer' : '') + '. ⚡',
      allowedMentions: { parse: [], users: [ownerId], repliedUser: false }
    };
  }
  return { text: answer, allowedMentions: { parse: [], users: [BOT_DEVELOPER_ID], repliedUser: false } };
}
