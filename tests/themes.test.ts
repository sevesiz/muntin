import assert from 'node:assert/strict'
import { test } from 'node:test'
import { themes } from '../src/lib/themes.ts'
import { readDiff } from '../src/lib/gitdiff.ts'

const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }

test('text is readable in every theme', () => {
  const low: string[] = []
  // Colours for added, removed and waiting are shared by all themes: see tokens.css.
  const shared = { light: ['#0b6b3a', '#a3232b', '#a34a00'], dark: ['#7fd6a0', '#ff9d9a', '#ffb35c'] }
  for (const [name, t] of Object.entries(themes)) for (const mode of ['light', 'dark'] as const) {
    const [bg, panel, soft, ink, dim, , accent, onAccent] = t[mode]
    const need = (what: string, a: string, b: string, min: number) => { const r = ratio(a, b); if (r < min) low.push(`${name} ${mode} ${what} ${r.toFixed(2)}`) }
    for (const [n, b] of [['bg', bg], ['panel', panel], ['soft', soft]] as const) { need(`text on ${n}`, ink, b, 6); need(`dim on ${n}`, dim, b, 4.5) }
    need('button', onAccent, accent, 4.5); need('accent on bg', accent, bg, 4.5)
    for (const c of shared[mode]) need(`${c} on bg`, c, bg, 4.5)
  }
  assert.deepEqual(low, [])
})
test('git diff output is split into files', () => {
  const d = readDiff(['diff --git a/a b.ts b/a b.ts', 'index 1..2 100644', '--- a/a b.ts\t', '+++ b/a b.ts\t', '@@ -1,2 +1,2 @@ fn', ' same', '-old', '+++ new', '@@ -9 +9 @@', '-x', '\\ No newline at end of file', 'diff --git a/z b/z', 'deleted file mode 100644', '--- a/z', '+++ /dev/null', '@@ -1 +0,0 @@', '-gone', ''].join('\n'))
  assert.deepEqual(d, [{ t: 'diff', file: 'a b.ts', lines: [[' ', 'same'], ['-', 'old'], ['+', '++ new'], [' ', '⋯'], ['-', 'x']] }, { t: 'diff', file: 'z', note: 'Deleted', lines: [['-', 'gone']] }])
})
