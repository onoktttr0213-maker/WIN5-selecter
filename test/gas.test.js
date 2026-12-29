// Apps Script を模擬して保存処理を確かめる：node test/gas.test.js
// --serve を付けると、画面を確認できるように起動したままにする
const fs = require('fs'), path = require('path'), vm = require('vm'), http = require('http'), assert = require('assert');
const root = path.join(__dirname, '..'), rows = [], props = { WIN5_PASS: 'test-pass' };
const sheet = {
  getLastRow: () => rows.length,
  deleteRow: n => rows.splice(n - 1, 1),
  getRange: (r, c, n) => ({
    getValues: () => rows.slice(r - 1, r - 1 + n).map(x => x.slice(0, 2)),
    setValues: v => { rows[r - 1] = v[0]; },
  }),
};
const ctx = {
  console,
  SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) },
};
vm.runInNewContext(fs.readFileSync(path.join(root, 'gas/Code.gs'), 'utf8'), ctx);
const raw = contents => JSON.parse(ctx.doPost({ postData: { contents } }));
const post = b => raw(JSON.stringify({ pass: 'test-pass', ...b }));
const w = (op, p, data) => post({ action: 'write', op, path: p, data });

assert.equal(post({ action: 'read', pass: 'x' }).code, 'bad_pass');
assert.equal(w('update', 'legs/a', {}).code, 'invalid_argument');
assert.equal(w('set', 'other/a', {}).code, 'invalid_argument');
assert.ok(w('set', 'legs/a', { on: { 1: true } }).ok);
assert.deepEqual(w('update', 'legs/a', { on: { 2: true } }).doc, { on: { 1: true, 2: true } });
const all = post({ action: 'read', since: -1 });
assert.deepEqual(all.docs, { 'legs/a': { on: { 1: true, 2: true } } });
assert.ok(post({ action: 'read', since: all.rev }).same);
assert.ok(w('delete', 'legs/a').ok);
assert.deepEqual(post({ action: 'read', since: -1 }).docs, {});
console.log('gas: ok');

if (process.argv.includes('--serve')) http.createServer((q, r) => {
  if (q.method === 'POST') {
    let b = '';
    q.on('data', d => { b += d; }).on('end', () => r.end(ctx.doPost({ postData: { contents: b } })));
    return;
  }
  const f = q.url.split(/[?#]/)[0].slice(1) || 'index.html';
  r.setHeader('Content-Type', f.endsWith('html') ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8');
  if (f === 'config.js') return r.end("const WIN5_GAS_URL='/gas';");
  if (!['index.html', 'store.js'].includes(f)) { r.statusCode = 404; return r.end(); }
  r.end(fs.readFileSync(path.join(root, f)));
}).listen(8123, '127.0.0.1', () => console.log('http://127.0.0.1:8123 （合言葉 test-pass）'));
