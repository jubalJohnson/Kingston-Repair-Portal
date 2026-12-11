# Kingston Road Repair Portal

A student web app for reporting potholes and checking repair progress at Kingston intersections. Residents can see whether an issue was reported, temporarily patched, or permanently repaired without signing in or asking staff for an update.

**Try it:** [Open the live demo](https://kingston-repair-portal.onrender.com/). No installation required. The first visit may take about a minute. This is not an official City of Kingston service. The demo uses fictional reports at real locations, and changes may reset.

**Run locally:** Install Node.js, run `npm start` in the project folder, then open [http://127.0.0.1:3000](http://127.0.0.1:3000). No separate dependencies to install.

## What it does

- Residents can submit a sample pothole report, search by intersection, and sort reports by count or date.
- Repeat reports about an open issue are grouped. A new report after a permanent repair starts a new entry and keeps the earlier repair in the history.
- Staff can update repair statuses, find locations where issues came back, and review private location notes.

For the local staff workspace, use the username and temporary password printed in the terminal. Live staff demo credentials are in the private course submission.
