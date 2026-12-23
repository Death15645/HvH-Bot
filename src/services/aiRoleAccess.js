import { BOT_DEVELOPER_ID } from './aiIdentity.js';

export const AI_OWNER_ID = process.env.AI_OWNER_ID || BOT_DEVELOPER_ID;
export const AI_ROLE_DENIED = '\u{1F512} My AI features are currently reserved for my owner.';

export function canUseAi(member) {
  return (member?.id || member?.user?.id) === AI_OWNER_ID;
}
