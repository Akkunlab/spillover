<div align="center">

<img src="icons/icon-128.png" alt="Spillover のアイコン" width="96">

# Spillover

**動画の光がとなりのモニターへ**

YouTube の動画を全画面にすると映像の端の色をまわりのモニターへ広げる Chrome 拡張

[**Chrome ウェブストアから追加**](https://chromewebstore.google.com/detail/ifeibponanodbnppeeffojdfjgfkfbih)

[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Manifest_V3-4285F4?logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

</div>

![3 枚のモニターの中央で動画を全画面にし、両側のモニターが映像の端の色で光っている様子](store/screenshots/ja/1-hero.png)

---

- **画面の境目が目立たなくなる** — 映像の端がそのまま外へ続き、となりのモニターがぼんやり同じ色に光る
- **何枚でもどこに並べても** — 2 枚なら片側、3 枚なら両側、4 枚なら外側のモニターまで光が届く。上下に並べても同じように光る
- **見ながら調整** — 動画プレーヤーの設定（歯車）の横にあるボタンから全画面のまま光を調整できる。「控えめ」「おすすめ」「鮮やか」から選ぶだけでも、細かく調整してもいい
- **端末の中だけで動く** — 縮小した映像から色の情報だけを読み取り、外部へは何も送らない

## しくみ

```mermaid
flowchart LR
    VIDEO["全画面の動画"] --> SAMPLE["64×36 に縮めた映像<br/>（最大 30 fps）"]
    SAMPLE --> FIELD["縁を外へ押し出した光<br/>（ぼかし・減衰）"]
    DISPLAYS["モニターの配置"] --> WINDOWS["光が届くモニターに<br/>全画面の窓を開く"]
    FIELD --> WINDOWS
```

光の色は映像を中心から外へ引き伸ばすように決まります。動画のすぐ外には映像の端の色が映り、そこから放射状に広がって「届く距離」の手前から暗くなり、やがて消えます。動画を映しているモニターから「届く距離」の範囲内にあるモニターだけが光ります。

## クイックスタート

必要なもの: Google Chrome（120 以上） / Node.js 22 以上 / pnpm / モニター 2 枚以上

```sh
git clone https://github.com/Akkunlab/spillover.git
cd spillover
pnpm install
pnpm run build
```

1. `chrome://extensions` でデベロッパーモードを ON にし、「パッケージ化されていない拡張機能を読み込む」で `dist/` を選ぶ
2. YouTube で動画を全画面にすると、まわりのモニターが光る
3. プレーヤー右下の Spillover ボタン（字幕と設定のあいだ）から光の強さとモニターごとのオン／オフを変えられる。ツールバーのアイコンからも同じ設定を開ける

`Alt+L` でオン／オフを切り替えられます。光っているモニターをクリックして `Esc` を押すと、次に全画面にするまで光が消えます。

### うまく動かないとき

- **全画面の動画がカクつく・止まる** — 設定の「細かく調整」で「更新回数（毎秒）」を 30 以下にする。リフレッシュレートの高いモニター（144Hz 以上）で光を頻繁に描き直すと、Chrome の描画が詰まって動画のデコードが止まることがある
- **光らないモニターがある** — 設定画面のモニター配置図で「オフ」「範囲外」になっていないか確かめる。「範囲外」なら「届く距離」を延ばすか「鮮やか」を選ぶ
- **入れ直した直後に光らない** — YouTube のタブを読み込み直す

## 開発

```sh
pnpm run typecheck
pnpm run codecheck:fix
pnpm test
pnpm run build:dev   # dist/reload.html を開くと拡張を読み込み直す
pnpm run package     # release/ にストア提出用の zip を作る
pnpm run store-shots # store/screenshots/ にストア用の画像を作る
pnpm run store-video # release/video/ にストア用の紹介動画を作る
```

```
src/
├── background/  裏方。光るモニターごとに窓を開け閉めする
├── content/     ページの中。映像を縮めて読み、プレーヤーにボタンを置く
├── glow/        光の窓。届いた映像から光を描く
├── options/     ツールバーから開く設定ページ
├── ui/          設定画面の部品。設定ページとプレーヤーのパネルで共用する
├── sites/       対応サイトごとの処理（いまは YouTube）
├── core/        光やモニターの配置に関する計算など、Chrome に依存しない処理
├── shared/      設定の保存と各部でやり取りするメッセージの型
└── dev/         開発中に拡張を読み込み直すページ
```

テストは `tests/` にあり、Chrome の API をモックに置き換えて実行します。`tests/dom/` では happy-dom 上で設定画面やプレーヤーのボタンを実際に押して動作を確かめます。push と pull request のたびに GitHub Actions で型チェック・lint・テスト・ビルドを実行します。

ストアの掲載文と審査用の説明は [store/listing.md](store/listing.md)、プライバシーポリシーは [PRIVACY.md](PRIVACY.md)。

## ライセンス

[MIT](LICENSE)
