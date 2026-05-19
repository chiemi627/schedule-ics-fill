# schedule-ics-fill

筑波技術大学などで使われている [会議スケジュール調整支援ツール](https://www.cs.k.tsukuba-tech.ac.jp/labo/schedule/) (日付 × 1〜6限のチェックボックス式) に、ICSファイル (Outlook 等) の予定を読み込んで「都合の悪い時間帯」を自動でチェックするブックマークレットです。

## できること

- ICS ファイル (`.ics`) をドラッグ＆ドロップすると、表示中の日程フォームの該当する時限にチェックが入ります
- フォームの `<th>` から時限の時間帯を毎回読み取るので、時間割が違うサイトでも自動で追従します
- 最後の「登録」ボタンは人間が押す方式 (誤検知の前に確認できる)

## インストール

1. このリポジトリの [`bookmarklet.html`](./bookmarklet.html) をローカルで開く
2. 表示される青いボタン「📅 ICS→調整ツール」をブラウザのブックマークバーにドラッグ＆ドロップ

## 使い方

1. Outlook 等で公開している ICS の URL (例: `https://outlook.office365.com/owa/calendar/.../calendar.ics`) をブラウザで開き、ファイルとして保存する
2. 調整ツールのページを開く (例: `list.cgi?a=...`)
3. ブックマークバーの「📅 ICS→調整ツール」をクリック
4. 表示されたオーバーレイに先ほどの `.ics` ファイルをドロップ (またはクリックで選択)
5. 自動でチェックが入る。氏名・コメントなどを確認して「登録」を手動で押す

## 対応している ICS の機能

- タイムゾーン: `Tokyo Standard Time` / `Asia/Tokyo` / `JST` / `Korea Standard Time` / `Asia/Seoul` / `KST` / `UTC` (Z 表記)
- 全日イベント (`VALUE=DATE`, 複数日対応、`DTEND` 非包含も正しく処理)
- 繰り返し (`RRULE`): `FREQ=DAILY` / `FREQ=WEEKLY` + `INTERVAL`, `COUNT`, `UNTIL`, `BYDAY`
- 除外日 (`EXDATE`)
- `STATUS:CANCELLED` と `TRANSP:TRANSPARENT` は除外

未対応:
- 月次 / 年次の繰り返し (`FREQ=MONTHLY`, `FREQ=YEARLY`)
- `RECURRENCE-ID` による個別変更
- ICS の自動取得 (CORS の都合上、手動ダウンロードが必要)

## なぜブックマークレット？

- インストール不要 (拡張機能要らず)
- Mac / Windows / Outlook / Google Calendar 等の組み合わせに依存しない
- ローカルファイルを読むだけなので、ICS の中身がどこにも送信されない

## 開発

- [`fill.js`](./fill.js) — 読みやすいソース
- [`bookmarklet.url.txt`](./bookmarklet.url.txt) — エンコード済み `javascript:` URL
- [`bookmarklet.html`](./bookmarklet.html) — 配布用ページ
- [`test.js`](./test.js) — Node でロジックを検証するためのスクリプト (要 `sample.ics`)

ソースを編集したあとは下記のように再生成:

```sh
node -e "
const fs = require('fs');
const src = fs.readFileSync('fill.js','utf8');
const url = 'javascript:' + encodeURIComponent(src.trim() + ';void(0);');
fs.writeFileSync('bookmarklet.url.txt', url);
const esc = (s) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\"/g,'&quot;').replace(/'/g,'&#39;');
const old = fs.readFileSync('bookmarklet.html','utf8');
fs.writeFileSync('bookmarklet.html', old.replace(/href=\"javascript:[^\"]*\"/, 'href=\"' + esc(url) + '\"'));
"
```

`sample.ics` は個人情報を含むため、リポジトリには含めません (`.gitignore` で除外)。動作確認したい場合は自分の Outlook 等から ICS をダウンロードして `sample.ics` として置き、`node test.js` を実行してください。

## ライセンス

MIT
