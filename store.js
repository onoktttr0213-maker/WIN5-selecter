/**
 * 保存先とのつなぎ役。index.html は window.claude.use('db' / 'user') だけを使うので、
 * 保存先を替えるときはこのファイルだけを直す。
 *   Claude のアーティファクト内 … Claude の共有データ（このファイルは何もしない）
 *   WIN5_GAS_URL あり          … Apps Script 経由でスプレッドシート（全員で共有）
 *   WIN5_GAS_URL なし          … この端末の localStorage（お試し用・共有されない）
 */
(() => {
  if (window.claude?.use) return;
  const URL_ = typeof WIN5_GAS_URL === 'string' ? WIN5_GAS_URL : '';
  const KEY = 'win5.store', PASS = 'win5.pass', POLL = 5000;
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, v); } catch { /* 保存できない環境では何もしない */ } };
  const clone = x => JSON.parse(JSON.stringify(x));
  const merge = (a, b) => {
    const o = { ...a };
    for (const k in b) o[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) ? merge(o[k] || {}, b[k]) : b[k];
    return o;
  };
  let docs = {}, rev = -1, writing = 0, wrote = 0;
  const subs = [];
  const snap = c => ({
    docs: Object.keys(docs).filter(p => p.split('/')[0] === c).sort().map(p => ({ id: p.split('/')[1], exists: true, data: () => docs[p] })),
    metadata: { fromCache: false, hasPendingWrites: false },
  });
  const fire = () => subs.forEach(s => s.next(snap(s.c)));

  /* 合言葉の入力 */
  const askPass = message => new Promise(done => {
    const d = document.createElement('dialog');
    d.innerHTML = '<form><h2>合言葉を入れてください</h2><p></p><label>主催者から聞いた合言葉<input type="password" required autocomplete="current-password"></label><div class="f"><button class="go">開く</button></div></form>';
    d.querySelector('p').textContent = message || '入れるのは、この端末で最初の1回だけです。';
    d.oncancel = e => e.preventDefault();
    d.querySelector('form').onsubmit = e => { e.preventDefault(); const v = d.querySelector('input').value; d.close(); d.remove(); done(v); };
    document.body.append(d);
    d.showModal();
  });

  let pass = get(PASS);
  async function call(body) {
    // Content-Type を付けない（text/plain のまま送る）と、Apps Script でも事前確認の通信が起きない
    const r = await fetch(URL_, { method: 'POST', body: JSON.stringify({ ...body, pass }) });
    const v = await r.json();
    if (v.ok) return v;
    throw { code: v.code || 'unavailable', message: v.error };
  }
  async function pull() {
    if (writing) return;
    const n = wrote, v = await call({ action: 'read', since: rev });
    if (writing || n !== wrote || v.same) return;       // 読んでいる間に書いたら、次の回に取り直す
    docs = v.docs; rev = v.rev; fire();
  }
  async function openGas() {
    let message = '';
    for (;;) {
      if (!pass) pass = await askPass(message);
      try { await pull(); put(PASS, pass); break; }
      catch (e) { if (e.code !== 'bad_pass') throw e; pass = ''; message = e.message; }
    }
    setInterval(() => { if (!document.hidden) pull().catch(() => {}); }, POLL);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pull().catch(() => {}); });
  }

  async function write(op, path, data) {
    if (URL_) {
      writing++; wrote++;
      try {
        const v = await call({ action: 'write', op, path, data });
        if (v.doc) docs[path] = v.doc; else delete docs[path];
      } catch (e) {
        throw { code: e.code === 'bad_pass' ? 'not_granted' : e.code || 'unavailable', message: e.message };
      } finally { writing--; }
    } else {
      docs = JSON.parse(get(KEY) || '{}');
      if (op === 'update' && !docs[path]) throw { code: 'invalid_argument' };
      if (op === 'delete') delete docs[path]; else docs[path] = op === 'update' ? merge(docs[path], data) : clone(data);
      put(KEY, JSON.stringify(docs));
    }
    if (!writing) fire();
  }

  const db = {
    collection: c => ({ onSnapshot: next => { const s = { c, next }; subs.push(s); setTimeout(() => next(snap(c))); return () => subs.splice(subs.indexOf(s), 1); } }),
    doc: p => ({
      get: async () => ({ exists: p in docs, data: () => docs[p] }),
      set: d => write('set', p, d), update: d => write('update', p, d), delete: () => write('delete', p),
    }),
  };
  let opened;
  const open = () => opened ??= URL_ ? openGas() : Promise.resolve().then(() => {
    docs = JSON.parse(get(KEY) || '{}');
    addEventListener('storage', e => { if (e.key === KEY) { docs = JSON.parse(e.newValue || '{}'); fire(); } });
  });
  let id = get('win5.uid');
  if (!id) { id = 'u' + crypto.getRandomValues(new Uint32Array(3)).join(''); put('win5.uid', id); }
  const user = { id: async () => id, can: async () => true };
  window.claude = { use: async n => { if (n === 'user') return user; if (n !== 'db') return null; await open(); return db; } };
})();
