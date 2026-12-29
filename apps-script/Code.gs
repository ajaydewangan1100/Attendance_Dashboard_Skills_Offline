// Attendance dashboard: reads the batch sheets listed in the "Batches" tab.
// Column A: batch name. Column B: link to that batch's Google Sheet. Row 1: headings.
const LIST_TAB = 'Batches';
const EXCLUDE_TABS = []; // tab names to ignore in every file, e.g. ['Template']

// JSON API for the dashboard server. Set API_KEY under Project Settings > Script properties.
function doGet(e) {
  const key = PropertiesService.getScriptProperties().getProperty('API_KEY');
  let body;
  if (!key || !e || e.parameter.key !== key) {
    body = { error: 'Wrong or missing API key' };
  } else {
    try {
      body = getData();
    } catch (err) {
      body = { error: err.message };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(body))
    .setMimeType(ContentService.MimeType.JSON);
}

function getData() {
  const list = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(LIST_TAB);
  if (!list) throw new Error('Add a tab named "' + LIST_TAB + '"');
  const students = [];
  const skipped = [];
  const seen = {};
  list.getDataRange().getValues().slice(1).forEach(function (row, i) {
    const label = String(row[0]).trim();
    const link = String(row[1] || '').trim();
    if (!link) return;
    const name = label || 'Row ' + (i + 2);
    const m = link.match(/\/d\/([A-Za-z0-9_-]+)/);
    if (!m) { skipped.push(name + ' (not a sheet link)'); return; }
    if (seen[m[1]]) { skipped.push(name + ' (same link listed twice)'); return; }
    seen[m[1]] = true;
    try {
      const ss = SpreadsheetApp.openById(m[1]);
      readSpreadsheet(ss, label || ss.getName(), students, skipped);
    } catch (e) {
      skipped.push(name + ' (' + e.message + ')');
    }
  });
  return { students: students, skipped: skipped };
}

function readSpreadsheet(ss, fileName, students, skipped) {
  const tz = ss.getSpreadsheetTimeZone();
  // A batch tab has Name, Email and Centre headers plus at least one date column.
  const tabs = [];
  ss.getSheets().forEach(function (sheet) {
    if (EXCLUDE_TABS.indexOf(sheet.getName()) !== -1) return;
    const values = sheet.getDataRange().getValues();
    const headerRow = findHeaderRow(values);
    if (headerRow !== -1 && values[headerRow].some(function (h) { return toIsoDate(h, tz); })) {
      tabs.push({ name: sheet.getName(), values: values, headerRow: headerRow });
    }
  });
  if (!tabs.length) skipped.push(fileName);

  tabs.forEach(function (t) {
    // The file name is the batch name; the tab name is added if a file has several.
    const batch = tabs.length > 1 ? fileName + ' - ' + t.name : fileName;
    const values = t.values;
    const headerRow = t.headerRow;

    // Columns are found by header text, so their position can change.
    const col = {};
    const dateCols = [];
    values[headerRow].forEach(function (h, i) {
      const date = toIsoDate(h, tz);
      if (date) { dateCols.push({ i: i, date: date }); return; }
      const key = String(h).trim().toLowerCase();
      if (key === 'name') col.name = i;
      else if (key === 'email') col.email = i;
      else if (key === 'contact') col.contact = i;
      else if (key === 'centre' || key === 'center') col.centre = i;
      else if (key.indexOf('active') === 0) col.status = i;
    });

    values.slice(headerRow + 1).forEach(function (row) {
      const name = String(row[col.name]).trim();
      if (!name) return;

      const marks = {};
      dateCols.forEach(function (d) {
        const v = String(row[d.i]).toUpperCase();
        // A cell without a checkbox is not counted for that student.
        if (v === 'TRUE') marks[d.date] = 1;
        else if (v === 'FALSE') marks[d.date] = 0;
      });

      students.push({
        batch: batch,
        name: name,
        email: String(row[col.email] || '').trim().toLowerCase(),
        contact: String(col.contact === undefined ? '' : row[col.contact]).trim(),
        centre: String(row[col.centre]).trim() || 'Not set',
        active: col.status !== undefined &&
                String(row[col.status]).trim().toLowerCase() === 'active',
        marks: marks
      });
    });
  });

}

function findHeaderRow(values) {
  for (let r = 0; r < Math.min(values.length, 5); r++) {
    const h = values[r].map(function (x) { return String(x).trim().toLowerCase(); });
    if (h.indexOf('name') !== -1 && h.indexOf('email') !== -1 &&
        (h.indexOf('centre') !== -1 || h.indexOf('center') !== -1)) return r;
  }
  return -1;
}

// Accepts real date cells and text such as 27-Dec-2026.
function toIsoDate(h, tz) {
  if (Object.prototype.toString.call(h) === '[object Date]') {
    return Utilities.formatDate(h, tz, 'yyyy-MM-dd');
  }
  const m = String(h).trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (!m) return null;
  const month = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) / 3 + 1;
  if (month % 1 !== 0 || month < 1) return null;
  return m[3] + '-' + ('0' + month).slice(-2) + '-' + ('0' + m[1]).slice(-2);
}
