# Connecting your calendars to OnTime

OnTime can read your calendar but never changes it. Open OnTime from the Chrome toolbar, select the ↗ button for the full view, then choose **Connections**. The same steps are under **Help** inside the extension.

You can connect calendars in two ways:

| Calendar | How to connect | How fast changes appear |
|---|---|---|
| Google Calendar | **Connect with Google** (if shown), or a calendar link | Sign-in: within a minute. Link: within about 5 minutes |
| Outlook / Microsoft 365 | Calendar link | Within about 5 minutes, plus any delay at Outlook |
| Apple iCloud | Calendar link | Within about 5 minutes, plus any delay at iCloud |

## Google Calendar: sign in

1. In OnTime, open **Connections** and select **Connect with Google**.
2. Choose your Google account and allow OnTime to *view* your calendars.
3. Tick the calendars you want reminders for, then select **Save calendar selection**.

Work or school accounts may need an administrator to allow OnTime. OnTime supports one Google account per Chrome profile. If you don't see **Connect with Google**, use a calendar link instead.

## Google Calendar: calendar link

1. On a computer, open [calendar.google.com](https://calendar.google.com).
2. Select the gear icon → **Settings**.
3. Under **Settings for my calendars** on the left, select the calendar.
4. Select **Integrate calendar**.
5. Copy **Secret address in iCal format**. Do not use the public address, and do not make the calendar public.
6. In OnTime, open **Connections**, choose **Google Calendar**, paste the link and select **Add calendar**.
7. Select **Allow** when Chrome asks whether OnTime may read from calendar.google.com.

If there is no secret address, your organisation has turned it off. Use Google sign-in instead.

## Outlook / Microsoft 365

1. Open Outlook on the web: [outlook.office.com](https://outlook.office.com) for work or school accounts, [outlook.live.com](https://outlook.live.com) for personal accounts.
2. Select the gear icon → **Calendar** → **Shared calendars**.
3. Under **Publish a calendar**, choose the calendar and **Can view all details**, then select **Publish**.
4. Copy the **ICS** link (not the HTML link).
5. In OnTime, open **Connections**, choose **Outlook / Microsoft 365**, paste the link and select **Add calendar**.
6. Select **Allow** when Chrome asks.

If you choose "Can view when I'm busy", meetings appear without titles or join links. If **Publish a calendar** is missing, your organisation has turned it off.

## Apple iCloud

1. Get the calendar's link:
   - **On a Mac:** open Calendar, Control-click the iCloud calendar → **Share Calendar…**, tick **Public Calendar** and copy the link.
   - **On iCloud.com:** open Calendar, select the share icon next to the calendar, turn on **Public Calendar** and select **Copy Link**.
2. In OnTime, open **Connections**, choose **Apple iCloud**, paste the link (it starts with `webcal://`) and select **Add calendar**.
3. Select **Allow** when Chrome asks.

iCloud calls this a "public" calendar: anyone with the link can view it, but it isn't listed or searchable. If you turn Public Calendar off, OnTime stops receiving updates.

## Good to know

- **Keep links private.** A calendar link works like a password. If one is exposed, reset or unpublish it in your calendar app, then remove it from OnTime and add the new link.
- **Connect each calendar once.** Connecting the same calendar by sign-in and by link can leave an old copy of a deleted meeting.
- **What's skipped.** All-day events and cancelled meetings never trigger reminders. With Google sign-in, meetings you declined are skipped too. Calendar links can't tell OnTime which invitations you declined.
- **Up to 10 calendar links**, plus one Google account.
- **Removing a calendar** deletes its link and meetings from OnTime and gives back Chrome's access to that provider. **Disconnect all** clears everything except your reminder settings.
- To fully revoke Google access, also remove OnTime at [myaccount.google.com/connections](https://myaccount.google.com/connections).

## Troubleshooting

| Message | What to do |
|---|---|
| "Paste the private iCal link from Google Calendar, Outlook or iCloud" | The link isn't one OnTime recognises. Copy it again using the steps above. Use the iCal/ICS address, not a web page link. |
| "Chrome did not allow OnTime to read this calendar" | Add the calendar again and choose **Allow** in Chrome's prompt. |
| "This calendar link no longer works" | The link was reset or unpublished. Remove it and add the new link. |
| "…events without a time zone…" | Some events have no time zone, so OnTime won't guess their time. Fix those events, or connect a different way. |
| No reminders appear | In **Settings**, select **Send a test reminder**. Allow Chrome notifications in your computer's settings and check Focus / Do Not Disturb. Chrome must be running and the computer awake. |
