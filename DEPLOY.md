# Put Lever on Hamza's phone

Lever is a static web app. Hosting it on your own address (free on Netlify) turns it into a real phone app with
camera rep counting, offline use and "time to train" notifications. You need a free Netlify account.

## Recommended — linked to GitHub (automatic updates + notifications)
The app lives in the private GitHub repo `hamzayousr4-ai/lever`. With the Netlify project linked to it, every change
pushed to `main` goes live automatically, and the reminder service builds itself. Notification keys are created and
stored automatically on first use — nothing to configure.

Link it once: Netlify project → **Build and deploy** → **Repository** tab → link GitHub → choose `hamzayousr4-ai/lever`,
branch `main`. Build settings come from `netlify.toml`; leave the boxes as they are.

## Option A — 2 minutes, no notifications
1. Unzip `lever.zip`.
2. Go to https://app.netlify.com/drop and drag the `lever` folder onto the page.
3. Open the address Netlify gives you on Hamza's phone, then install it:
   - **iPhone (Safari):** Share → **Add to Home Screen**
   - **Android (Chrome):** menu → **Install app**

Camera counting and offline work straight away. Notifications need Option B.

## Option B — 10 minutes, everything including notifications
Needs Node.js 20+ on your computer (https://nodejs.org).

```bash
cd lever
npm install
npx netlify login          # opens the browser once
npx netlify init           # "Create & configure a new site", accept the defaults
npm run setup              # creates the private notification keys and saves them to Netlify
npx netlify deploy --prod --build
```

Then on Hamza's phone: open the site → install it (as above) → open the installed app → **My Program → App & notifications →
Training-day notifications** → allow. Tap **Send a test** to check. Notifications arrive at the training time set under
*Calendar reminders* on his training days. On iPhone they only work from the installed app (iOS 16.4 or newer).

## Using the camera counter
On any rep exercise (push-ups, pike push-ups, squats, lunges, bridges, good mornings) tap **Count reps with camera**.
Turn the phone sideways, prop it on the floor 2–3 m away, side-on, whole body in view. It counts reps, flags reps that
weren't deep enough or had sagging hips, and suggests the technique rating. The pose tracking runs on the phone —
video is never uploaded or saved. The first use downloads the tracker (about 20 MB); after that it works offline.

## Moving his existing progress
If he already used the Claude-hosted version: in that version tap **My Program → Copy backup**, then in the new app
**My Program → Restore from backup** and paste.
