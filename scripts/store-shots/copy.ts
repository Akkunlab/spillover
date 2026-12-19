export type Lang = 'en' | 'ja'
export type Shot = 'hero' | 'layouts' | 'settings' | 'presets' | 'promo'
export type Caption = [title: string, subtitle: string]

export const COPY: Record<Lang, Record<Exclude<Shot, 'promo'>, Caption>> = {
  en: {
    hero: [
      'Let your video spill onto every screen',
      'The colors at the edge of a fullscreen video flow onto the monitors around it.',
    ],
    layouts: [
      'Two, three or four monitors',
      'The monitors next to the video light up, and the light fades further out.',
    ],
    settings: [
      'Adjust it right over the video',
      'Open the settings from the player, even in fullscreen.',
    ],
    presets: ['Subtle, Recommended or Vivid', 'Pick a look in one click, or fine-tune it.'],
  },
  ja: {
    hero: [
      '動画の光が、となりのモニターへ',
      '全画面にした動画の縁の色が、まわりのモニターへ広がります。',
    ],
    layouts: [
      '2 枚でも、3 枚でも、4 枚でも',
      '動画のとなりのモニターが光り、遠くへいくほど静かに消えます。',
    ],
    settings: ['全画面のまま、動画の上で調整', 'プレーヤーのボタンから、その場で設定を開けます。'],
    presets: ['控えめ・おすすめ・鮮やか', 'ひと押しで選べて、細かい調整もできます。'],
  },
}

export const LAYOUT_COPY: Record<Lang, Caption[]> = {
  en: [
    ['2 monitors', 'The other one lights up'],
    ['3 monitors', 'Both sides light up'],
    ['4 monitors', 'The light carries on outward'],
  ],
  ja: [
    ['モニター 2 枚', 'もう 1 枚が光る'],
    ['モニター 3 枚', '両側が光る'],
    ['モニター 4 枚', '外側まで光が続く'],
  ],
}
