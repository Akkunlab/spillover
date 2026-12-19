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
      '動画の光がとなりのモニターへ',
      '動画を全画面にすると、映像の端の色がまわりのモニターへ広がります',
    ],
    layouts: [
      '2 枚でも 3 枚でも 4 枚でも',
      '動画のとなりのモニターが光り、離れるほど薄れていきます',
    ],
    settings: ['全画面のまま動画の上で調整', 'プレーヤーのボタンからその場で設定を開けます'],
    presets: ['控えめ・おすすめ・鮮やか', 'ひと押しで選べるほか、細かく調整することもできます'],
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

export type VideoLine = 'intro' | 'spill' | 'follow' | 'tagline'

export const VIDEO_COPY: Record<Lang, Record<VideoLine, string>> = {
  en: {
    intro: 'Fullscreen a video',
    spill: 'and its light spills onto the monitors around it',
    follow: 'The light changes color with every scene',
    tagline: 'A free Chrome extension',
  },
  ja: {
    intro: '動画を全画面にすると',
    spill: '光がまわりのモニターへ広がる',
    follow: '場面に合わせて光の色も変わる',
    tagline: '無料の Chrome 拡張機能',
  },
}

export type Part = string | [text: string, step: number]

export const VIDEO_STEPS: Record<Lang, Record<'layouts' | 'presets', Part[]>> = {
  en: {
    layouts: [['Two', 0], ', ', ['three', 1], ' or ', ['four', 2], ' monitors'],
    presets: [['Subtle', 0], ', ', ['Recommended', 1], ' or ', ['Vivid', 2]],
  },
  ja: {
    layouts: [['2 枚でも', 0], ' ', ['3 枚でも', 1], ' ', ['4 枚でも', 2]],
    presets: [['控えめ', 0], '・', ['おすすめ', 1], '・', ['鮮やか', 2]],
  },
}
