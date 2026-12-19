# Chrome Web Store listing

The name and the short description come from `_locales/*/messages.json` (`name`, `description`). Everything else is pasted into the developer dashboard.

## Store listing

- Category: Entertainment
- Languages: English (default), Japanese

### Detailed description (English)

```
Spillover makes a fullscreen YouTube video spill its light onto the monitors around it.

When you put a video into fullscreen, Spillover opens a borderless window on each of your other monitors and fills it with a soft glow that continues the picture outward: the colours at the edge of the video stretch across the bezel and slowly fade away. The frame of the screen disappears and the video feels larger than the monitor it plays on.

WORKS WITH ANY LAYOUT
• Two monitors: the light goes to the other one.
• Three in a row: both sides light up.
• Four or more: the light carries on to the outer monitors too.
• Monitors above or below are handled the same way. You can turn any monitor off.

ADJUST WHILE YOU WATCH
• A button next to the player's settings opens Spillover's settings right over the video, even in fullscreen.
• Pick Subtle, Recommended or Vivid, or fine-tune reach, fade-out, softness, brightness and color.
• A live map of your monitors shows the result as you change settings.
• Alt+L turns the light on or off.

PRIVATE BY DESIGN
Spillover reads only a tiny 64×36 copy of the video to learn its colours. Everything happens on your computer: no network requests, no analytics, no account.

Needs two or more monitors. YouTube is a trademark of Google LLC; Spillover is not affiliated with or endorsed by YouTube or Google.
```

### 詳しい説明（日本語）

```
Spillover は、YouTube の動画を全画面にすると、その光をまわりのモニターへ広げる拡張機能です。

ほかのモニターに枠のないウィンドウを開き、映像の端の色をやわらかな光として広げます。画面の境目が目立たなくなり、映像がモニターよりひと回り大きく感じられます。

どんな並べ方でも
・2 枚なら、もう 1 枚にも光が届きます。
・3 枚を横に並べれば、両側が光ります。
・4 枚以上なら、外側のモニターまで光が続きます。
・上下に並べたモニターも同じように光ります。モニターごとに光をオフにできます。

見ながら調整
・プレーヤーの設定ボタンの横にある Spillover のボタンから、全画面のまま設定を開けます。
・「控えめ」「おすすめ」「鮮やか」の 3 種類から選べます。光の届く距離や消え方、ぼかし、明るさ、色の濃さも細かく調整できます。
・設定の変更はモニターの図にすぐ反映されます。
・Alt+L で光のオン／オフを切り替えられます。

すべての処理を端末内で
色を拾うために読み取るのは、64×36 ピクセルに縮小した映像だけです。すべての処理はお使いの端末内で行います。通信やアクセス解析は行わず、アカウント登録も不要です。

モニターが 2 枚以上必要です。YouTube は Google LLC の商標です。Spillover は YouTube および Google とは無関係で、両者の承認も受けていません。
```

### Images

| Asset            | Size        | File                                                                            |
| ---------------- | ----------- | ------------------------------------------------------------------------------- |
| Icon             | 128×128 PNG | `icons/icon-128.png`                                                            |
| Screenshots      | 1280×800    | `store/screenshots/en/*.png` (English), `store/screenshots/ja/*.png` (Japanese) |
| Small promo tile | 440×280     | `store/screenshots/promo-440x280.png`                                           |

The screenshots are composites made by `pnpm run store-shots`. The video in them is an original scene drawn by the script, so no third-party footage appears. The light on the side monitors and the settings panel are drawn by the extension's own code (`src/core/field.ts`, `src/ui/settings-ui.ts`), so they match what the extension shows.

## Privacy practices

### Single purpose

```
Extend the light of a fullscreen YouTube video onto the user's other monitors.
```

### Permission justifications

| Permission                                  | Justification                                                                                                                                                   |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `system.display`                            | Reads the position and size of the user's monitors to decide which monitors are next to the fullscreen video and where to place the light windows.              |
| `storage`                                   | Saves the user's light settings and the list of monitors the user turned off.                                                                                   |
| `scripting`                                 | Adds the content script to YouTube tabs that were already open when the extension is installed or updated, so the user does not have to reload them.            |
| Host permission `https://www.youtube.com/*` | The content script detects when a YouTube video enters fullscreen and reads a 64×36 downscaled copy of the video to know its colours. It runs on no other site. |

### Remote code

No, I am not using remote code. All code is packaged in the extension.

### Data usage

- Tick **Website content** only: the extension reads downscaled video pixels on youtube.com. They are processed locally, passed only between the extension's own pages and discarded right after drawing.
- Certify all three statements: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used to determine creditworthiness or for lending.

### Privacy policy URL

```
https://github.com/Akkunlab/spillover/blob/main/PRIVACY.md
```

The repository must be public for this URL to work.

## Distribution

- Visibility: start as Unlisted to try the review and the install flow, then switch to Public.
- Regions: all.
- Build the upload with `pnpm run package` and upload `release/spillover-<version>.zip`.
