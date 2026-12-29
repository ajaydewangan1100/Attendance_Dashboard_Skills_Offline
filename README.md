# Attendance Dashboard

Weekly, monthly, batch, centre, student and follow-up reports from Google Sheets.

    Batch sheets  ->  Apps Script (on your master sheet)  ->  Node server  ->  Browser

## 1. Run locally with sample data

Needs Node 22 or newer. No packages to install.

    npm run local

Open http://localhost:3000

## 2. Connect your sheets

1. Create a master Google Sheet with a tab named `Batches`: column A batch name, column B sheet link, row 1 headings.
2. In it, open Extensions > Apps Script and paste `apps-script/Code.gs`.
3. Project Settings > Script properties: add `API_KEY` with a long random value.
4. Deploy > New deployment > Web app. Execute as: Me. Who has access: Anyone.
5. Copy `.env.example` to `.env`, then set `APPS_SCRIPT_URL` (the URL ending in `/exec`) and `API_KEY`.
6. Run `npm run local` again.

To add a batch, add a row to `Batches`. No code change or redeploy.

## 3. Deploy on Render

1. In Render, choose New > Blueprint and pick this repository.
2. Enter `APPS_SCRIPT_URL` and `API_KEY` when asked.

Free services sleep after 15 minutes without traffic and take about a minute to wake.
Render says free instances are not meant for production use.

## 4-Week Report

Centre-wise attendance for each batch's last 4 weeks that had classes. A week's heading shows only the days
a class was held. Percentage = ticks / (learners x class days). Follows the Batch, Centre, Status and To filters.

## Student count looks wrong?

1. Set Status to All.
2. Open the Data check tab and compare "Rows in sheet" with the sheet.

## Updates

The page refreshes every 60 seconds and the server keeps sheet data for `CACHE_SECONDS` (60),
so a tick normally appears within about two minutes.

## Privacy

There is no login: anyone with the link can see names, centres and attendance.
Email and phone are hidden unless `SHOW_CONTACTS=true`. Keep it `false` on a public deployment.
Never commit `.env` or sheet links to this repository.

## How attendance is counted

- A class counts once per batch and date, across all centres, if at least one student of the batch is ticked.
- Every other cell, including a blank one, counts as absent, also for late joiners.
- A student is inactive only if the status says so. A blank or unusual status counts as active.
- Only the tab named `Attendance` is read from each file (or the only attendance tab, if there is just one).

## Tests

    npm test
