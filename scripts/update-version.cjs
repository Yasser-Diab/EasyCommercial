const fs = require('node:fs');
const assert = require('node:assert/strict');
const next = process.argv[2];
const current = require('../package.json').version;
const code = v => v.split('.').reduce((n,x) => n*1000 + Number(x),0);
assert.match(next || '',/^(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})\.(0|[1-9]\d{0,2})$/);
assert.ok(code(next) > code(current),'Choose a higher stable version.');
const changes = new Map();
for (const file of ['package.json','package-lock.json','config/app-variants.json','capacitor.config.json']) {
  const data = JSON.parse(fs.readFileSync(file,'utf8'));
  const key = file === 'capacitor.config.json' ? 'appVersion':'version';
  assert.equal(data[key], current,file);
  data[key] = next;
  if(file === 'package-lock.json') data.packages[''].version = next;
  changes.set(file,JSON.stringify(data,null,2)+'\n');
}
const gradle = 'android/app/build.gradle';
const text = fs.readFileSync(gradle,'utf8');
assert.ok(text.includes('versionName "' + current + '"') && /versionCode\s+\d+/.test(text));
changes.set(gradle,text.replace(/versionCode\s+\d+/, 'versionCode '+code(next))
  .replace(/versionName\s+"[^"]+"/,'versionName "'+next+'"'));
for(const [file,content] of changes) fs.writeFileSync(file,content);
console.log(current,'->',next,'Android versionCode',code(next));
