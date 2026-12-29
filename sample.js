// Made-up data, used when APPS_SCRIPT_URL is not set.
module.exports = function sample() {
  const dates = ['2026-12-27', '2026-12-26', '2026-12-20', '2026-12-19', '2026-12-13', '2026-12-12', '2026-12-06', '2026-11-29'];
  const students = [];
  ['Sample Batch A', 'Sample Batch B'].forEach((batch, b) => {
    for (let i = 0; i < 12; i++) {
      const marks = {};
      dates.forEach((d, j) => { marks[d] = (i * 7 + j * 3 + b) % (i % 4 + 2) === 0 && i % 3 === 0 ? 0 : (i + j) % 5 ? 1 : 0; });
      students.push({
        batch, name: `Student ${b * 12 + i + 1}`, email: `student${b * 12 + i + 1}@example.com`,
        contact: '0000000000', centre: i % 2 ? 'Indore' : 'Bhopal', active: i % 6 !== 5, marks,
      });
    }
  });
  return { students, skipped: [] };
};
