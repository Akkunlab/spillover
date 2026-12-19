# Privacy Policy

Last updated: December 19, 2026

Spillover is a Chrome extension that extends the light of a fullscreen YouTube video onto your other monitors.

## What the extension reads

- **Video pixels.** While a YouTube video is in fullscreen, the extension draws the video into a small canvas (about 64 × 36 pixels) to know the colours near its edges. These pixels are passed only between the extension's own pages on your computer and are discarded right after they are drawn.
- **Monitor layout.** The extension reads the position and size of your monitors (`system.display`) to decide where to show the light.

## What the extension stores

- Your settings (reach, fade, blur, brightness, saturation, smoothing, frame rate, black-bar option, on / off) in `chrome.storage.sync`, which Chrome may sync across your own signed-in browsers.
- The IDs of monitors you turned off, in `chrome.storage.local`.
- While the light is on, the IDs of the tab and windows it opened, in `chrome.storage.session`. This is cleared when the browser closes.

## What the extension does not do

- It sends no data anywhere. It makes no network requests, uses no analytics and loads no remote code.
- It does not read your account, history, comments or any page other than YouTube.
- It does not sell or share data with anyone.

## Contact

Questions or problems: open an issue at https://github.com/Akkunlab/spillover/issues

---

# プライバシーポリシー

最終更新日: 2026 年 12 月 19 日

Spillover は、全画面にした YouTube の動画の光を、まわりのモニターへ広げる Chrome 拡張です。

## 読み取る情報

- **動画の画素** — YouTube の動画が全画面のあいだ、縁の色を知るために、動画を小さな canvas（約 64 × 36 画素）に描きます。この画素はお使いのコンピューターの中で拡張のページどうしに渡すだけで、描き終えたらすぐに破棄します。
- **モニターの配置** — 光を出す場所を決めるため、モニターの位置と大きさ（`system.display`）を読みます。

## 保存する情報

- 設定（広がり・減衰・ぼかし・明るさ・彩度・なめらかさ・フレームレート・黒帯の除去・オン / オフ）を `chrome.storage.sync` に保存します。Chrome にログインしていれば、ご自身のほかのブラウザへ同期されることがあります。
- オフにしたモニターの ID を `chrome.storage.local` に保存します。
- 光っているあいだ、開いたタブとウィンドウの ID を `chrome.storage.session` に保存します。ブラウザを閉じると消えます。

## しないこと

- データをどこにも送りません。通信、アクセス解析、外部のコードの読み込みはしていません。
- アカウント、履歴、コメント、YouTube 以外のページは読みません。
- データを販売・共有しません。

## 連絡先

質問・不具合は https://github.com/Akkunlab/spillover/issues へ issue を立ててください。
