'use strict';

const cairo = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function generatedTime(value) {
  if (!value) return '';
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? cairo.format(d).replace(',', '') : '';
}
function author(value) {
  const name = String(value || '').trim();
  return name && (/^by\s/i.test(name) ? name : 'By ' + name);
}
module.exports = { generatedTime, author };
