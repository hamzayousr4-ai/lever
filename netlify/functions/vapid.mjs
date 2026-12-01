import { getVapid } from '../lib/vapid.mjs';
export default async () => Response.json({ key: (await getVapid()).publicKey });
export const config = { path: '/.netlify/functions/vapid' };
