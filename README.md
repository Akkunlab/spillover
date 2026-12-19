<div align="center">

<img src="icons/icon-128.png" alt="Spillover のアイコン" width="96">

# Spillover

**動画の光が、となりのモニターまであふれる。**

YouTube を全画面にすると、映像の縁の色をまわりのモニターへ広げる Chrome 拡張。

[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Chrome Extension](https://img.shields.io/badge/Chrome-Manifest_V3-4285F4?logo=googlechrome&logoColor=white)](https://developer.chrome.com/docs/extensions/develop/migrate/what-is-mv3)
[![License: MIT](https://img.shields.io/badge/License-MIT-green)](LICENSE)

</div>

---

- **画面の枠が消える** — 映像の縁がそのまま外へ続き、となりのモニターがぼんやり同じ色に光る
- **何枚でも、どこに並べても** — 2 枚なら片側、3 枚なら両側、4 枚なら外側のモニターまで光が届く。上下の配置も同じように扱う
- **見ながら調整** — 動画プレーヤーの設定（歯車）の横にあるボタンから、全画面のまま光を調整できる。「控えめ / おすすめ / 鮮やか」から選ぶだけでもよく、細かいつまみも用意している
- **端末の中だけで動く** — 映像は縮小した色の情報としてだけ読み、外部へは何も送らない

## しくみ

```mermaid
flowchart LR
    VIDEO["全画面の動画"] --> SAMPLE["64×36 に縮めた映像<br/>（最大 30 fps）"]
    SAMPLE --> FIELD["縁を外へ押し出した光<br/>（ぼかし・減衰）"]
    DISPLAYS["モニターの配置"] --> WINDOWS["光が届くモニターに<br/>全画面の窓を開く"]
    FIELD --> WINDOWS
```

光の色は「映像を中心から外へ引き伸ばす」ように決まります。動画のすぐ外は縁の色、遠くほど縁の色がそのまま放射状に伸び、届く距離の手前から暗くなって消えます。光を出すモニターは、動画のモニターからの距離が「広がり」の範囲に入るものだけです。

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
3. プレーヤー右下の Spillover のボタン（字幕と設定のあいだ）から、光の強さとモニターごとのオン / オフを変えられる。ツールバーのアイコンからも同じ設定を開ける

オン / オフの切り替えは `Alt+L`。光っているモニターをクリックして `Esc` を押すと、次に全画面にするまで消えます。

### うまく動かないとき

- **全画面の動画がカクつく・止まる** — 設定の「細かく調整」で「更新回数（毎秒）」を 30 以下にする。リフレッシュレートの高いモニター（144Hz 以上）で光を速く描き直すと、Chrome の描画が詰まって動画のデコードが止まることがある
- **光らないモニターがある** — 設定のモニターの図で「オフ」「届かない」になっていないか確かめる。「届かない」なら「光の届く距離」を広げるか、「鮮やか」を選ぶ
- **入れ直した直後に光らない** — YouTube のタブを読み込み直す

## 開発

```sh
pnpm run typecheck
pnpm run codecheck:fix
pnpm test
pnpm run build:dev   # dist/reload.html を開くと拡張を読み込み直す
pnpm run package     # release/ にストア提出用の zip を作る
```

ストアの掲載文と審査用の説明は [store/listing.md](store/listing.md)、プライバシーポリシーは [PRIVACY.md](PRIVACY.md)。

## ライセンス

[MIT](LICENSE)
