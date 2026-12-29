/**
 * みんなのWIN5 の保存先。スプレッドシートの「win5」シートに、1行1件（パス, 中身のJSON, 更新日時）で置く。
 *
 * 準備：新しいスプレッドシートを作り、「拡張機能」→「Apps Script」にこのファイルを貼る。
 *       「プロジェクトの設定」→「スクリプト プロパティ」に WIN5_PASS（8文字以上の合言葉）を足す。
 *       「デプロイ」→「ウェブアプリ」（実行：自分／アクセス：全員）で出た URL を config.js に入れる。
 *       合言葉はこのファイルにも config.js にも書かない（リポジトリに載ると誰でも読めるため）。
 */
const SHEET = 'win5';
const PATH = /^(events|members|picks|legs|plans|results)\/[A-Za-z0-9_-]{1,120}$/;
const MAX_DOC = 45000;                     // 1つのセルに入るのは5万文字まで
const MAX_ROWS = 5000;

function doGet() {
  return json_({ ok: true, app: 'win5' });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return json_({ ok: false, code: 'unavailable', error: '混み合っています。少し待ってからやり直してください' });
  try {
    return json_(handle_(JSON.parse(e.postData.contents)));
  } catch (error) {
    console.error(error);
    return json_({ ok: false, code: 'unavailable', error: '処理できませんでした' });
  } finally {
    lock.releaseLock();
  }
}

function json_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(q) {
  const props = PropertiesService.getScriptProperties();
  const pass = props.getProperty('WIN5_PASS') || '';
  if (pass.length < 8) return { ok: false, code: 'not_granted', error: 'Apps Script に WIN5_PASS（8文字以上）が設定されていません' };
  if (q.pass !== pass) return { ok: false, code: 'bad_pass', error: '合言葉が違います' };
  const rev = Number(props.getProperty('WIN5_REV') || 0);
  if (q.action === 'read') {
    if (q.since === rev) return { ok: true, same: true };
    const docs = {};
    rows_().forEach(r => { docs[r[0]] = JSON.parse(r[1]); });
    return { ok: true, rev, docs };
  }
  if (q.action !== 'write' || !['set', 'update', 'delete'].includes(q.op) || !PATH.test(q.path)) return bad_('対応していない操作です');
  const doc = write_(q);
  if (doc && doc.error) return bad_(doc.error);
  SpreadsheetApp.flush();
  props.setProperty('WIN5_REV', String(rev + 1));
  return { ok: true, doc };
}

function bad_(error) {
  return { ok: false, code: 'invalid_argument', error };
}

function sheet_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  return book.getSheetByName(SHEET) || book.insertSheet(SHEET);
}

function rows_() {
  const s = sheet_(), n = s.getLastRow();
  return n ? s.getRange(1, 1, n, 2).getValues() : [];
}

/** 書いた後の中身を返す（削除なら null） */
function write_(q) {
  const s = sheet_(), rows = rows_(), i = rows.findIndex(r => r[0] === q.path);
  if (q.op === 'delete') {
    if (i >= 0) s.deleteRow(i + 1);
    return null;
  }
  if (!q.data || typeof q.data !== 'object' || Array.isArray(q.data)) return { error: '中身がありません' };
  if (q.op === 'update' && i < 0) return { error: '更新する相手がありません' };
  if (i < 0 && rows.length >= MAX_ROWS) return { error: '保存できる件数を超えました' };
  const doc = q.op === 'update' ? merge_(JSON.parse(rows[i][1]), q.data) : q.data;
  const text = JSON.stringify(doc);
  if (text.length > MAX_DOC) return { error: '1件の中身が大きすぎます' };
  s.getRange(i < 0 ? rows.length + 1 : i + 1, 1, 1, 3).setValues([[q.path, text, new Date()]]);
  return doc;
}

function merge_(a, b) {
  const o = Object.assign({}, a);
  Object.keys(b).forEach(k => {
    const v = b[k];
    o[k] = v && typeof v === 'object' && !Array.isArray(v) ? merge_(o[k] || {}, v) : v;
  });
  return o;
}
