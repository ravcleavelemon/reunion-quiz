# 同窓会クイズ大会

同窓会の余興で使うクイズアプリ。テレビに問題を出し、チームの代表1台のスマホ（最大10台ほど）がQRコードから参加して答える。
説明や画面の文言は日本語。利用者向けの手順は README.md にある。

## 構成

ビルドなしの静的ファイル。GitHub Pages（`main` のルート）で公開し、通信は Firebase Realtime Database（無料プラン、認証なし）。

- `host.html` テレビ兼司会の画面。進行と採点の親で、状態は localStorage の `quiz-host` に持ち、`rooms/{部屋}/state` に書き出す
- `index.html` 参加者のスマホ画面。`?r=部屋番号` で開く
- `edit.html` 問題の編集。IndexedDB に保存し、「みんなで編集」中は Firebase にも同期
- `common.js` 問題の形式 `TYPES`、採点 `judge`、通信 `db`、問題の保存、暗号化共有 `openShare`、見本の問題
- `lib.js` firebase compat (app + database) と qrcode-generator をまとめたもの。手で編集しない
- `config.js` `DATABASE_URL` と大会名。URLが空なら同じブラウザー内だけのお試しモード
- `firebase-rules.json` Firebaseの管理画面に手で貼るルール。変えたら、貼り直しが必要だと利用者に必ず伝える

## 決めたこと

- 流れ: 参加待ち → 手動スタート → 出題 → 締め切り（各チームの回答を表示）→ 手動で正解発表・加点 → 次の問題 → 3位から結果発表
- 正解は、発表するまで Firebase に送らない
- 問題・答え・写真、編集用リンク（`#k=` のキー）をリポジトリに入れない。リポジトリは公開
- 共有の問題は、リンクのキーから作った鍵で暗号化して `quizzes/{id}` に置く。スタート時に最新を読み、その後は固定
- 部屋番号は6文字。ルールの `$room.length === 6` と対応
- スタート後も新しいチームが参加できる（締め切る機能は検討中）

## 形式を増やすとき

`common.js` の `TYPES`・`judge`・`showAnswer`・`correctText`、`index.html` の `question()`、`host.html` の `live()`、`edit.html` の `form()` と `problem()` を直す。
候補: 写真が少しずつ見える、イントロ、動画、段階ヒント、写真の場所をタップ、手書き、持ち点を賭ける、アンケート型。

## 確認のしかた

- `python3 -m http.server` で配信し、Playwright で司会1画面とスマホ数台を開いて、全形式を最初から最後まで通す
- 10チーム、長いチーム名、長い問題文、写真ありでも、テレビ画面（16:9）からはみ出さないこと
- Firebase の代わりに `firebase-server@1.1.0`（`firebase@7` と一緒に入れる）が使える。名前は `localhost:5000` のようにポートまで付ける。予備の通信方式（long polling）には非対応
- 本物の Firebase と実機のスマホでは未確認（2026-12-22 時点）

`main` に入れると公開中のサイトにすぐ反映される。大会の直前は変更しない。

## このファイルの更新

形式を足したとき、決めたことが変わったとき、本物の Firebase や実機で確認できたときは、同じ変更の中でこのファイルと README.md も直す。
