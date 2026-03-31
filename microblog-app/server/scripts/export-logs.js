const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
if (args.length < 1) {
  console.error('Usage: node export-logs.js <pino-log-file> [output-base-name]');
  process.exit(1);
}

const logPath = path.resolve(args[0]);
const outBase = args[1] ? args[1] : 'exported-logs';
const jsonTarget = path.resolve(`${outBase}.json`);
const mdTarget = path.resolve(`${outBase}.md`);

if (!fs.existsSync(logPath)) {
  console.error(`Log file not found: ${logPath}`);
  process.exit(2);
}

const input = fs.readFileSync(logPath, 'utf-8');
const lines = input.split(/\r?\n/).filter(Boolean);
const items = [];
for (const line of lines) {
  try {
    // pino logs are JSON per line
    const parsed = JSON.parse(line);
    items.push(parsed);
  } catch (err) {
    // skip non-json lines
  }
}

fs.writeFileSync(jsonTarget, JSON.stringify(items, null, 2), 'utf-8');

const fields = ['time', 'level', 'msg', 'reqId', 'method', 'url', 'statusCode', 'user'];
const rows = [
  ['| ' + fields.join(' | ') + ' |',
   '| ' + fields.map(() => '---').join(' | ') + ' |'],
];
for (const item of items) {
  const row = fields.map((field) => {
    const value = item[field] ?? (item.req && item.req[field]) ?? (item.res && item.res[field]);
    if (typeof value === 'object') return JSON.stringify(value);
    return value !== undefined ? `${value}` : '';
  });
  rows.push('| ' + row.join(' | ') + ' |');
}
fs.writeFileSync(mdTarget, rows.join('\n'), 'utf-8');

console.log(`Exported ${items.length} log entries.`);
console.log(`Wrote ${jsonTarget} and ${mdTarget}.`);
