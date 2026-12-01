export default async () => Response.json({ key: process.env.VAPID_PUBLIC_KEY || '' });
export const config = { path: '/.netlify/functions/vapid' };
