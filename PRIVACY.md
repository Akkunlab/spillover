# Privacy Policy

Last updated: December 19, 2026

Spillover is a Chrome extension that extends the light of a fullscreen YouTube video onto your other monitors.

## What the extension reads

- **Video pixels.** While a YouTube video is in fullscreen, the extension draws the video into a small canvas (about 64 × 36 pixels) to know the colors near its edges. These pixels are passed only between the extension's own pages on your computer and are discarded right after they are drawn.
- **Monitor layout.** The extension reads the position and size of your monitors (`system.display`) to decide where to show the light.

## What the extension stores

- Your settings (on / off, reach, fade, softness, color sampling, brightness, color intensity, color changes, updates per second, ignore black bars) in `chrome.storage.sync`, which Chrome may sync across your own signed-in browsers.
- The IDs of monitors you turned off, in `chrome.storage.local`.
- While the light is on, the ID of the video tab and the IDs of the light windows it opened, in `chrome.storage.session`. This is cleared when the browser closes.

## What the extension does not do

- It sends no data anywhere. It makes no network requests, uses no analytics and loads no remote code.
- It does not read your account, history, comments or any page other than YouTube.
- It does not sell or share data with anyone.

## Contact

Questions or problems: open an issue at https://github.com/Akkunlab/spillover/issues

---

# プライバシーポリシー

最終更新日: 2026 年 12 月 19 日

Spillover は全画面で再生中の YouTube 動画の光をまわりのモニターに広げる Chrome 拡張です。

## 読み取る情報

- **動画の画素** — YouTube 動画を全画面で表示しているあいだ、映像の端の色を拾うために動画を小さな canvas（約 64 × 36 ピクセル）に描きます。この画素はお使いの端末内で拡張機能のページ間でのみ受け渡し、描き終えたらすぐに破棄します。
- **モニターの配置** — 光を出す場所を決めるため、モニターの位置と大きさ（`system.display`）を読みます。

## 保存する情報

- 設定（オン／オフ・届く距離・消え方・ぼかし・色を拾う幅・明るさ・色の濃さ・色の変わり方・更新回数・黒い帯を除外）を `chrome.storage.sync` に保存します。Chrome にログインしていれば、ご自身が使うほかのブラウザにも同期されることがあります。
- オフにしたモニターの ID を `chrome.storage.local` に保存します。
- 光っているあいだ、動画を表示しているタブの ID と光を表示するために開いたウィンドウの ID を `chrome.storage.session` に保存します。ブラウザを閉じると消えます。

## しないこと

- データをどこにも送りません。通信、アクセス解析、外部コードの読み込みは行いません。
- アカウント、履歴、コメント、YouTube 以外のページは読みません。
- データを販売・共有しません。

## 連絡先

ご質問や不具合の報告は https://github.com/Akkunlab/spillover/issues で issue を立ててください。
