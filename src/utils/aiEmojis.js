export const AI_EMOJI_PALETTE = '🤓😋😭😈🥀🙏🏻😅😴🤣😼😕😛💥💀😳😂😏✅👍🏻🎮🥹😁🥰😜🤔🤭😡😤🤑☠️🌚😺😸🎉🔥❤️💋🫶🏻👍🏻👎🏻🌹🗿🎀🗑️⚔️🔒🛡️❓⁉️❌🆒';

function localHour(date) {
  let hour = date.getUTCHours();
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: process.env.AI_REACTION_TIMEZONE || 'UTC', hour: '2-digit', hourCycle: 'h23'
    });
    hour = Number(formatter.formatToParts(date).find(part => part.type === 'hour')?.value ?? hour);
  } catch {}
  return hour;
}

export function pickAiEmoji(value = '', date = new Date()) {
  const text = String(value).toLowerCase();
  const groups = [
    [/\b(game|gaming|minecraft|play|valorant|fortnite)\b/, ['🎮', '🔥', '🆒', '⚔️']],
    [/\b(funny|joke|laugh|lol|haha|humor)\b/, ['🤣', '😂', '😅', '😜', '🤭']],
    [/\b(sad|sorry|loss|lost|cry|grief)\b/, ['🥀', '😭', '🫶🏻', '🥹']],
    [/\b(thank|thanks|love|kind|appreciate)\b/, ['❤️', '🫶🏻', '🥰', '🌹', '🙏🏻', '💋']],
    [/\b(food|eat|recipe|delicious|snack|taste)\b/, ['😋', '😁', '🆒']],
    [/\b(sleep|tired|bed|night|rest)\b/, ['😴', '🌚', '😺']],
    [/\b(surprise|wow|shocked|unexpected|amazing)\b/, ['😳', '💥', '😛', '⁉️']],
    [/\b(money|cash|profit|rich|price)\b/, ['🤑', '😏', '🗿']],
    [/\b(delete|remove|trash|clean)\b/, ['🗑️', '✅', '💀']],
    [/\b(cat|cute|kitten|pet)\b/, ['😺', '😸', '🎀', '🥰']],
    [/\b(angry|annoyed|rage|frustrated)\b/, ['😡', '😤', '☠️']],
    [/\b(error|failed|failure|wrong|invalid)\b/, ['❌', '😕', '💀', '👎🏻']],
    [/\b(security|protect|moderation|ban|mute|hide|admin)\b/, ['🛡️', '🔒', '⚔️', '✅']],
    [/\b(question|why|how|explain|what|learn)\b/, ['🤔', '🤓', '❓', '⁉️']],
    [/\b(win|success|done|great|awesome|congrats)\b/, ['🎉', '✅', '🔥', '😁', '👍🏻']]
  ];
  const hour = localHour(date);
  const fallback = hour >= 5 && hour < 12 ? ['😺', '😁', '🆒', '🤓']
    : hour >= 12 && hour < 18 ? ['🔥', '😏', '💥', '🗿']
    : hour >= 18 && hour < 22 ? ['😼', '🌚', '🎀', '😈']
    : ['😴', '🌚', '🥀', '😺'];
  const choices = groups.find(([pattern]) => pattern.test(text))?.[1] || fallback;
  const hash = [...text].reduce((n, char) => (n + char.codePointAt(0)) % 65536, hour);
  return choices[hash % choices.length];
}
