// Notification signing keys. Uses environment variables if set; otherwise creates a key pair once
// and keeps it in Netlify Blobs, so notifications work with zero setup.
import { getStore } from '@netlify/blobs';
import * as webpush from 'web-push';
let cached = null;
export async function getVapid() {
  if (cached) return cached;
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
    cached = { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY };
  } else {
    const store = getStore('lever-config');
    cached = await store.get('vapid', { type: 'json' }).catch(() => null);
    if (!cached?.publicKey) { cached = webpush.generateVAPIDKeys(); await store.setJSON('vapid', cached); }
  }
  const subject = process.env.VAPID_SUBJECT || process.env.URL || 'mailto:admin@example.com';
  webpush.setVapidDetails(subject.startsWith('http') || subject.startsWith('mailto:') ? subject : 'mailto:' + subject, cached.publicKey, cached.privateKey);
  return cached;
}
