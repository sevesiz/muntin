/** Colours: background, panel, soft, text, dim text, lines, accent, text on accent. */
type Colours = readonly [string, string, string, string, string, string, string, string]
export type Theme = { name: string; light: Colours; dark: Colours }

export const themes = {
  muntin: { name: 'Muntin', light: ['#ffffff', '#ffffff', '#f4f4f3', '#141414', '#686866', '#e3e3e0', '#1746e0', '#ffffff'], dark: ['#171717', '#212121', '#242424', '#eeeeec', '#a09f9b', '#353534', '#8fabff', '#0d1430'] },
  github: { name: 'GitHub', light: ['#ffffff', '#ffffff', '#f6f8fa', '#1f2328', '#59636e', '#d1d9e0', '#0969da', '#ffffff'], dark: ['#0d1117', '#151b23', '#1c232c', '#f0f6fc', '#9198a1', '#3d444d', '#4493f8', '#08121f'] },
  catppuccin: { name: 'Catppuccin', light: ['#eff1f5', '#f7f8fa', '#e6e9ef', '#4c4f69', '#5c5f77', '#ccd0da', '#8839ef', '#ffffff'], dark: ['#1e1e2e', '#262637', '#313244', '#cdd6f4', '#a6adc8', '#45475a', '#cba6f7', '#1e1e2e'] },
  tokyo: { name: 'Tokyo Night', light: ['#e6e7ed', '#f0f1f5', '#dcdee6', '#343b58', '#4c5272', '#c4c8da', '#2959aa', '#ffffff'], dark: ['#1a1b26', '#22232f', '#292e42', '#c0caf5', '#9aa5ce', '#3b4261', '#7aa2f7', '#15161e'] },
  rose: { name: 'Rosé Pine', light: ['#faf4ed', '#fffaf3', '#f2e9e1', '#464261', '#69647f', '#dfdad9', '#286983', '#ffffff'], dark: ['#191724', '#1f1d2e', '#26233a', '#e0def4', '#a19db8', '#403d52', '#ebbcba', '#191724'] },
  gruvbox: { name: 'Gruvbox', light: ['#fbf1c7', '#fdf6d8', '#f2e5bc', '#3c3836', '#665c54', '#d5c4a1', '#076678', '#ffffff'], dark: ['#282828', '#32302f', '#3c3836', '#ebdbb2', '#bdae93', '#504945', '#fabd2f', '#282828'] },
  nord: { name: 'Nord', light: ['#eceff4', '#f7f8fa', '#e5e9f0', '#2e3440', '#4c566a', '#d0d6e1', '#476a96', '#ffffff'], dark: ['#2e3440', '#353c4a', '#3b4252', '#eceff4', '#b4bdcd', '#4c566a', '#88c0d0', '#2e3440'] },
  everforest: { name: 'Everforest', light: ['#fdf6e3', '#fffbef', '#f4f0d9', '#46535a', '#5f6b63', '#e0dcc7', '#556c00', '#ffffff'], dark: ['#2d353b', '#333e43', '#39444a', '#ddd2b8', '#adb6a9', '#475258', '#a7c080', '#2d353b'] },
  solarized: { name: 'Solarized', light: ['#fdf6e3', '#fffbf0', '#eee8d5', '#3b5058', '#546970', '#dcd6c3', '#1f6fa8', '#ffffff'], dark: ['#002b36', '#073642', '#0a3d4a', '#dbe3e3', '#9aa8a8', '#17505e', '#5bb0ec', '#002b36'] },
  dracula: { name: 'Dracula', light: ['#fffbeb', '#fffdf5', '#f3efdc', '#1f1f1f', '#635d47', '#dedbc8', '#644ac9', '#ffffff'], dark: ['#282a36', '#313341', '#383a4a', '#f8f8f2', '#b3b9d1', '#4d5066', '#bd93f9', '#21222c'] },
  contrast: { name: 'High contrast', light: ['#ffffff', '#ffffff', '#f0f0f0', '#000000', '#333333', '#767676', '#0000c8', '#ffffff'], dark: ['#000000', '#0a0a0a', '#1a1a1a', '#ffffff', '#d6d6d6', '#8c8c8c', '#ffe14d', '#000000'] },
} satisfies Record<string, Theme>
export type ThemeName = keyof typeof themes

export const names = ['bg', 'panel', 'soft', 'ink', 'dim', 'line', 'accent', 'accent-ink'] as const
export const themeStyle = (name: ThemeName, mode: 'light' | 'dark') => names.map((n, i) => `--${n}:${(themes[name] ?? themes.muntin)[mode][i]}`).join(';')

export const fonts = {
  hanken: { name: 'Hanken Grotesk', css: "'Hanken Grotesk Variable', var(--kr)" },
  system: { name: 'System', css: "'Segoe UI Variable Text', 'Segoe UI', -apple-system, var(--kr)" },
  serif: { name: 'Serif', css: "'Sitka Text', Cambria, Georgia, 'Batang', serif" },
  mono: { name: 'Monospace', css: 'var(--mono)' },
}
export type FontName = keyof typeof fonts
