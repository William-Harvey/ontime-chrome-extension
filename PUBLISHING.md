# Publishing OnTime to the Chrome Web Store

For the publisher only. Nothing in this file ships in the extension.

## What works without any setup

Calendar links (Google, Outlook, iCloud), reminders, sound and notifications need no configuration. If you publish without a Google OAuth client, the **Connect with Google** option is simply hidden and Google users connect with a calendar link.

## 1. Create the store item and get its ID

1. Register at the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole) (one-time fee).
2. Run `npm run package`. This creates `dist/ontime-<version>.zip` with only runtime files. Upload that zip, not a zip of the whole folder: the store rejects a `key` field in the manifest, and the script removes one if present.
3. Upload the zip as a new item and save it as a draft. Note the **item ID**. This is the extension ID your users will have.
4. Optional, for local testing with Google sign-in: in the dashboard, open **Package → View public key** and add it to your local `manifest.json` as `"key": "…"`. Your unpacked copy then has the same ID as the store version, so one OAuth client works for both. Never commit or upload that line; `npm run package` strips it.

## 2. Set up Google sign-in (optional but recommended)

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project for OnTime and enable the **Google Calendar API**.
2. Configure **Google Auth Platform** (OAuth consent screen): user type **External**, app name OnTime, your support email, your privacy policy URL and homepage.
3. Add only these scopes:
   - `https://www.googleapis.com/auth/calendar.events.readonly`
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
4. Create an **OAuth client ID** of type **Chrome Extension** using the store item ID from step 1. No client secret is needed; never put a secret in the extension.
5. Add the client ID to the manifest: `python3 configure.py YOUR_CLIENT_ID.apps.googleusercontent.com`
6. **Publish the app** on the consent screen and submit it for **verification**. Both scopes are classed as sensitive. Until Google verifies the app, users see an "unverified app" warning and at most 100 users can sign in. Verification needs a published privacy policy, a homepage on a domain you have verified, and usually a short demo video of the sign-in and how calendar data is used.

## 3. Complete the listing

- **Privacy policy:** finish `PRIVACY.md` (fill in the bracketed fields) and host it at a public URL.
- **Single purpose:** "Shows the user's upcoming meetings from their own calendars and reminds them before each meeting starts."
- **Permission justifications:**
  - `storage`: saves settings, connected calendars and cached meetings on the device.
  - `alarms`: schedules reminders and calendar refreshes.
  - `notifications`: shows meeting reminders.
  - `identity`: Google sign-in for read-only calendar access.
  - `offscreen`: plays the reminder sound.
  - `scripting`: shows the optional reminder bar on web pages, only after the user turns it on.
  - `tts`: optional spoken reminder, off by default.
  - `https://www.googleapis.com/*`: reads Google Calendar after sign-in.
  - Optional `http://*/*` and `https://*/*`: requested only when the user turns on the reminder bar. The bar script only displays a meeting title and countdown; it does not read, collect or change page content. Broad host access, even optional, may lengthen store review.
  - Optional hosts (`calendar.google.com`, `outlook.office365.com`, `outlook.office.com`, `outlook.live.com`, `*.icloud.com`): requested only when the user adds a calendar link from that provider, and released when it is removed.
- **Data usage:** declare that the extension handles the user's calendar data, that it is not sold or transferred, and is used only for the single purpose. Choose the categories in the dashboard that best match calendar events and sign-in.
- **Remote code:** none. All code, including the iCal parser (`vendor/ical.js`, MPL-2.0), is bundled.
- Screenshots (1280×800), a 128×128 icon (`icons/128.png`) and a short description.

## 4. Before each release

1. `npm test` must pass (Node.js 20+).
2. Increase `version` in `manifest.json` (and `package.json`).
3. Load the unpacked folder at `chrome://extensions` and check, on a real machine:
   - **Settings → Send a test reminder**: window, sound and desktop notification appear. Preview each of the five sounds at low and high volume. Turn on the reminder bar, accept Chrome's prompt and check it on a few sites. Snooze returns after two minutes; dismiss stops it.
   - Connect one real calendar of each kind you support (Google sign-in, Google link, Outlook link, iCloud link). Create a short meeting, confirm it appears, move it, cancel it.
   - Two overlapping meetings and one recurring meeting remind separately; **Join meeting** opens the right link.
   - Restart Chrome and sleep/wake the computer; reminders resume.
4. `npm run package` and upload `dist/ontime-<version>.zip`.

## Known limits to state in the listing

- Chrome must be running and the computer awake. This is not an alarm clock and cannot guarantee a reminder.
- Calendar links refresh every five minutes and depend on how quickly the provider updates them. Links cannot identify which invitations the user declined.
- Calendar links that contain events with no time zone are refused rather than risk a wrong reminder time.
- Desktop Chrome only. Other browsers are not supported.
