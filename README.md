# OnTime — Meeting reminders

A Chrome extension that shows your upcoming meetings and reminds you before each one starts: a desktop notification, a chime and a reminder window you can't miss, with one-click joining. Works with Google Calendar, Outlook / Microsoft 365 and Apple iCloud. Read-only; your meeting details stay in your browser.

## For users

1. Install OnTime from the Chrome Web Store and pin it from Chrome's extensions menu.
2. Click OnTime in the toolbar, then the ↗ button to open the full view.
3. Open **Connections** and add your calendar. Step-by-step instructions for each provider are under **Help** in the extension, and in [CONNECTING-CALENDARS.md](CONNECTING-CALENDARS.md).
4. In **Settings**, choose when and how you're reminded, then select **Send a test reminder** to check that notifications and sound work on your computer.

### What OnTime does

- Up to three reminders: by default 10 minutes before (desktop notification and sound), 2 minutes before (reminder window) and at the start. Each time is adjustable, and the third reminder can be switched off or set up to 2 minutes after the start.
- Five reminder sounds (Chime, Bell, Marimba, Beeps, Alarm) with preview and volume.
- The urgent sound repeats every 20 seconds for up to two minutes until you join, snooze or dismiss.
- Optional reminder bar along the bottom of your tabs: green at the first reminder, flashing orange from the second. Close it with ×; the next reminder brings it back. Turning it on asks Chrome to let OnTime show the bar on all sites. The bar never reads the pages, and it can't appear on Chrome's own pages or the Chrome Web Store.
- Snooze for two minutes, dismiss a meeting's reminders, or pause all reminders for an hour.
- Shows the minutes to your next meeting on the toolbar icon. `!` means a calendar needs attention.
- Optional: read the meeting title aloud, and hide titles from notifications.
- Skips all-day events and cancelled meetings. With Google sign-in, also skips meetings you declined.

### Limits

- Chrome must be running and your computer awake. Reminders more than two minutes late are skipped so old meetings aren't replayed after sleep.
- Focus / Do Not Disturb and your system notification settings can hide notifications.
- Closing the reminder window does not dismiss the meeting; use Join, Snooze or Dismiss.

## For developers

No build step and no npm dependencies.

- `npm test` runs the tests (Node.js 20+).
- `npm run package` creates the Chrome Web Store zip in `dist/`.
- Load the folder unpacked at `chrome://extensions` (Developer mode) for local testing.
- Publishing, Google sign-in setup and the release checklist: [PUBLISHING.md](PUBLISHING.md).

Source map: `background.js` scheduling and delivery; `core.js` scheduling rules, event normalisation and calendar-link validation; `calendar.js` Google Calendar API; `feed.js` calendar-link fetching and iCal parsing; `vendor/ical.js` bundled ICAL.js 2.2.1 (MPL-2.0); `index.html`, `app.js`, `styles.css` dashboard, connections, settings and help; `reminder.*` reminder window; `offscreen.*` and `sounds.js` reminder sounds; `tabbar.js` optional reminder bar on web pages; `configure.py` adds the Google OAuth client ID to the manifest.
