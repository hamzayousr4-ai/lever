// One-time: creates the notification keys and stores them in your Netlify site's settings.
import * as webpush from 'web-push';
import { execSync } from 'node:child_process';
const { publicKey, privateKey } = webpush.generateVAPIDKeys();
const email = process.argv[2] || 'mailto:admin@example.com';
for (const [k, v] of [['VAPID_PUBLIC_KEY', publicKey], ['VAPID_PRIVATE_KEY', privateKey], ['VAPID_SUBJECT', email.startsWith('mailto:') ? email : 'mailto:' + email]]) {
  execSync(`npx netlify env:set ${k} "${v}"`, { stdio: 'inherit' });
}
console.log('Notification keys saved to Netlify. Now run: npx netlify deploy --prod');
