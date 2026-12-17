export const themes = {
  light: {
    name: 'Светлая',
    dark: false,
    ink: '#201f3e',
    muted: '#57546c',
    paper: '#f6f5fa',
    surface: '#ffffff',
    field: '#fbfafd',
    line: '#dfddea',
    accent: '#6846d7',
    onAccent: '#ffffff',
    tint: '#f0ecff',
    like: '#bc3151',
    error: '#a33230',
    errorBg: '#fff0ed',
    scene: {
      sky: ['#111836', '#393679', '#9965a0', '#fa8a83', '#ffcf93', '#e68784'],
      light: ['#fffce1', '#ffca78'],
      glow: '#ffad6e',
      sun: '#fff4cc',
      clouds: '#ffb098',
      ridges: ['#e37c80', '#ac5984', '#74457f', '#463475'],
      water: ['#ffc184', '#e47d88', '#79528c', '#1c2050'],
      forest: ['#332962', '#1e1e49', '#111734'],
    },
  },
  midnight: {
    name: 'Полночь',
    dark: true,
    ink: '#f3f5ff',
    muted: '#c3cfea',
    paper: '#0b1020',
    surface: '#151d33',
    field: '#10172a',
    line: '#354261',
    accent: '#a6bdff',
    onAccent: '#101c3b',
    tint: '#23335a',
    like: '#ff91a9',
    error: '#ffb7bd',
    errorBg: '#482336',
    scene: {
      sky: ['#030822', '#0c1746', '#213c87', '#5265b3', '#829add', '#5d76cc'],
      light: ['#ffffff', '#b0e2ff'],
      glow: '#739fff',
      sun: '#dcf6ff',
      clouds: '#829ee4',
      ridges: ['#526bba', '#354995', '#213574', '#162254'],
      water: ['#87c6ff', '#4a73d3', '#2c449c', '#10163f'],
      forest: ['#0f1a4a', '#091338', '#050a21'],
    },
  },
  lagoon: {
    name: 'Лагуна',
    dark: false,
    ink: '#133936',
    muted: '#365a56',
    paper: '#eaf6f3',
    surface: '#fbfffe',
    field: '#f1f9f7',
    line: '#c4dfd9',
    accent: '#006d65',
    onAccent: '#ffffff',
    tint: '#d3f3eb',
    like: '#ba344c',
    error: '#952c32',
    errorBg: '#ffe9e8',
    scene: {
      sky: ['#062539', '#095068', '#278e9e', '#72d7c8', '#fbe5a0', '#79ddc9'],
      light: ['#fffde5', '#fff5ac'],
      glow: '#b4ffda',
      sun: '#fffddd',
      clouds: '#baffea',
      ridges: ['#79cbb6', '#43a6a1', '#267f8b', '#136078'],
      water: ['#c6f7cf', '#5cd9bf', '#168e98', '#073c5d'],
      forest: ['#104d60', '#093b4d', '#062434'],
    },
  },
  sunset: {
    name: 'Закат',
    dark: true,
    ink: '#fff2e9',
    muted: '#f0cbc5',
    paper: '#1e121b',
    surface: '#301e27',
    field: '#25171f',
    line: '#61414b',
    accent: '#ffae83',
    onAccent: '#381622',
    tint: '#54303a',
    like: '#ff94ad',
    error: '#ffc0ca',
    errorBg: '#552633',
    scene: {
      sky: ['#290f2c', '#692043', '#c44352', '#ff774c', '#ffd080', '#ffad72'],
      light: ['#fffbc1', '#ffac49'],
      glow: '#ff8b38',
      sun: '#ffe4ae',
      clouds: '#ffbc71',
      ridges: ['#f57944', '#c44743', '#923346', '#68233e'],
      water: ['#ffcc6f', '#fa6e48', '#a73150', '#531838'],
      forest: ['#572041', '#39172e', '#200e20'],
    },
  },
} as const;

export type ThemeId = keyof typeof themes;
export const themeIds = Object.keys(themes) as ThemeId[];
export function readTheme(value: string | null): ThemeId {
  return themeIds.find((id) => id === value) ?? 'light';
}

export function readPreferences(value: string | null) {
  // Accept the original plain theme ID when upgrading an existing install.
  let settings: { id?: string; calm?: boolean; motion?: boolean } | null = null;
  try {
    if (value?.startsWith('{')) settings = JSON.parse(value);
  } catch {}
  return {
    id: readTheme(settings?.id ?? value),
    calm: settings?.calm !== false,
    motion: settings?.motion !== false,
  };
}
export type Preferences = ReturnType<typeof readPreferences>;
