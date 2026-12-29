const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const head = ['Name', 'Email', 'Contact', 'Centre', 'Active/inactive', '27-Dec-2026', '26-Dec-2026'];
const tab = (name, rows) => ({ getName: () => name, getDataRange: () => ({ getValues: () => rows }) });

function read(tabs) {
  const context = { Utilities: {} };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), context);
  const students = [];
  const skipped = [];
  context.readSpreadsheet({ getSpreadsheetTimeZone: () => 'UTC', getSheets: () => tabs }, 'B5', students, skipped);
  return JSON.parse(JSON.stringify({ students, skipped }));
}

const main = [head, ['A', '', '', 'Indore', 'Active', true, '']];
const rough = [head, ['Z', '', '', 'Indore', 'Active', false, false]];

test('reads only the Attendance tab and counts blanks as absent', () => {
  const { students } = read([tab('30 Nov low attendance', rough), tab('Attendance', main)]);
  assert.deepStrictEqual(students.map((s) => [s.batch, s.name]), [['B5', 'A']]);
  assert.deepStrictEqual(students[0].marks, { '2026-12-27': 1, '2026-12-26': 0 });
});

test('reads the only attendance tab whatever its name', () => {
  assert.strictEqual(read([tab('Sheet1', main)]).students.length, 1);
});

test('skips a file when the main tab is unclear', () => {
  const result = read([tab('One', main), tab('Two', rough)]);
  assert.strictEqual(result.students.length, 0);
  assert.match(result.skipped[0], /no tab named/);
});
