// Attendance dashboard: reads the batch sheets listed in the "Batches" tab.
// Column A: batch name. Column B: link to that batch's Google Sheet. Row 1: headings.
const LIST_TAB = 'Batches';
// Only this tab is read from each file, so rough-work tabs are ignored.
const MAIN_TAB = 'Attendance';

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
  const checks = [];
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
      readSpreadsheet(ss, label || ss.getName(), students, skipped, checks);
    } catch (e) {
      skipped.push(name + ' (' + e.message + ')');
    }
  });
  return { students: students, skipped: skipped, checks: checks };
}

function readSpreadsheet(ss, fileName, students, skipped, checks) {
  const tz = ss.getSpreadsheetTimeZone();
  const found = findMainTab(ss, tz);
  if (!found) {
    skipped.push(fileName + ' (no tab named "' + MAIN_TAB + '" with attendance columns)');
    return;
  }
  const values = found.values;
  const headerRow = found.headerRow;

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
    // The "Active/Inactive" header wins over any other header starting with "Active".
    else if (key.indexOf('active') === 0 && (col.status === undefined || key.indexOf('/') !== -1)) col.status = i;
  });

  // Counts that explain any difference between the sheet and the dashboard.
  const check = {
    batch: fileName, tab: found.title, otherTabs: found.others, dateColumns: dateCols.length,
    statusColumn: col.status === undefined ? 'Not found' :
      columnLetter(col.status) + ': ' + String(values[headerRow][col.status]).trim(),
    otherValues: {},
    // Headers that look like dates but are not in the 27-Dec-2026 form.
    unreadDates: values[headerRow].filter(function (h) {
      return !toIsoDate(h, tz) && /^\s*\d{1,2}\s*[-\/. ]\s*(\d{1,2}|[A-Za-z]{3,})/.test(String(h));
    }).map(String),
    rows: 0, read: 0, active: 0, inactive: 0, otherStatus: 0, noNameRows: []
  };
  checks.push(check);

  values.slice(headerRow + 1).forEach(function (row, r) {
    const name = String(row[col.name]).trim();
    const hasDetails = [col.email, col.contact].some(function (i) {
      return i !== undefined && String(row[i]).trim() !== '';
    });
    if (!name && !hasDetails) return;
    check.rows++;
    if (!name) { check.noNameRows.push(headerRow + r + 2); return; }
    check.read++;
    const rawStatus = col.status === undefined ? '' : String(row[col.status]).trim();
    const status = rawStatus.toLowerCase().replace(/[^a-z]/g, '');
    // Only a status that says inactive (including typos like "Inatcive") is inactive.
    const isActive = !/^(in|not)/.test(status);
    if (status === 'active') check.active++;
    else if (!isActive) check.inactive++;
    else {
      check.otherStatus++;
      const label = rawStatus || '(blank)';
      check.otherValues[label] = (check.otherValues[label] || 0) + 1;
    }

    const marks = {};
    dateCols.forEach(function (d) {
      // Anything other than a tick, including a blank cell, counts as absent.
      marks[d.date] = String(row[d.i]).toUpperCase() === 'TRUE' ? 1 : 0;
    });

    students.push({
      batch: fileName,
      name: name,
      email: String(row[col.email] || '').trim().toLowerCase(),
      contact: String(col.contact === undefined ? '' : row[col.contact]).trim(),
      centre: String(row[col.centre]).trim() || 'Not set',
      active: isActive,
      marks: marks
    });
  });
}

// The tab named MAIN_TAB, or the only tab in the file that looks like attendance.
function findMainTab(ss, tz) {
  const usable = [];
  ss.getSheets().forEach(function (sheet) {
    const values = sheet.getDataRange().getValues();
    const headerRow = findHeaderRow(values);
    if (headerRow !== -1 && values[headerRow].some(function (h) { return toIsoDate(h, tz); })) {
      usable.push({ title: sheet.getName(), name: sheet.getName().trim().toLowerCase(), values: values, headerRow: headerRow });
    }
  });
  const named = usable.filter(function (t) { return t.name === MAIN_TAB.toLowerCase(); });
  const main = named[0] || (usable.length === 1 ? usable[0] : null);
  if (main) {
    main.others = usable.filter(function (t) { return t !== main; }).map(function (t) { return t.title; });
  }
  return main;
}

// 0 -> A, 26 -> AA
function columnLetter(i) {
  return (i >= 26 ? columnLetter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));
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
