# keiba-dashboard への組み込み

keiba-dashboard はビルドのない静的サイトなので、フォルダごと置けば動く。

1. `index.html`・`store.js`・`config.js` を `keiba-dashboard/win5/` に置く（`public` という名前のフォルダは使わない）
2. ナビから `win5/` へリンクする。または、ページの中に次を置く

   ```html
   <iframe src="win5/" title="みんなのWIN5" style="width:100%;height:100vh;border:0"></iframe>
   ```

3. Apps Script は台帳用（`keiba-dashboard/gas/Code.gs`）と分ける。台帳側を触らずに済み、合言葉も別にできる

## 気をつけること

- `member.html` のログインは画面側だけの確認なので、WIN5 のデータは守れない。守るのは Apps Script の `WIN5_PASS`
- `styles.css` や Tailwind を WIN5 のページに読み込まない（同じ名前の指定がぶつかる）。別ページか iframe にする
- 色をサイトに合わせるときは、`index.html` の先頭の `:root` にある `--turf`（面の色）と `--turf2` などを変える。
  「買い目をコピー」「＋開催を作る」の文字色だけは `#0c5f3c` と直接書いてある
- 端末に保存する名前はすべて `win5.` で始まり、サイト側の `keiba…` とは重ならない
