/** Finds what may be the name of a file in what an agent writes. Whether it exists is looked up later. */
export type Named = { name: string; line?: number }

/** Where full paths start on a Mac. Only these, so that /clear or a part of an address isn't taken for one. */
const ROOT = '/(?:Users|Volumes|Applications|Library|private|tmp|var|opt|usr|etc|home)/'
const FULL = `(?:[A-Za-z]:[\\\\/]|~[\\\\/]|/[c-h]/|${ROOT})`
export const HAS_PLACE = new RegExp(FULL)
export const isFull = (p: string) => new RegExp(`^(?:[A-Za-z]:[\\\\/]|~[\\\\/]|${ROOT})`).test(p)

const LINE = /(?::(\d+)(?:[-:]\d+)?|#L(\d+)(?:-L?\d+)?)$/
/** A drive, ~ or dots, then folders, then a name with an ending. */
const FILE = /(?:[A-Za-z]:[\\/]|~[\\/]|\/(?=(?:Users|Volumes|Applications|Library|private|tmp|var|opt|usr|etc|home)\/)|(?:\.{1,2}[\\/])+)?(?:[\p{L}\p{N}_@+.()[\]-]+[\\/])*[\p{L}\p{N}_@+-][\p{L}\p{N}_@+.-]*\.[A-Za-z][A-Za-z0-9]{0,9}(?![A-Za-z0-9])(?::\d+(?:[-:]\d+)?|#L\d+(?:-L?\d+)?)?/gu

/** A full path, or something that ends in a slash. */
const isFolder = (t: string) => t.length <= 300 && (t[0] !== '/' || isFull(t)) && !/^[\\/]{2}|[\n<>"|?*]|:\/\//.test(t) && !/:/.test(t.replace(/^[A-Za-z]:(?=[\\/])/, '')) && (/^(?:[A-Za-z]:|~)[\\/][^\\/]/.test(t) || t[0] === '/' || /[\p{L}\p{N}_)\]-][\\/]$/u.test(t))

/** In quotes, alone on a line, or up to the next space. */
const PLACES = new RegExp(`(["'\`])(${FULL}[^"'\`\\n<>|*?]{1,260})\\1|^[ \\t]*(${FULL}[^"'\`\\n<>|*?:]{1,260})$|(?<![\\w/\\\\.:~])(${FULL}[^\\s"'\`<>|*?;,()]{1,260})`, 'gm')
/** Full paths in commands, their output and messages. Whether they exist is looked up later. */
export function places(text: string): string[] {
  const out = new Set<string>()
  for (const m of text.replaceAll('\\\\', '\\').matchAll(PLACES)) out.add(tidy(m[2] ?? m[3] ?? m[4]!))
  return [...out]
}
/** The way Git Bash writes a drive becomes the usual one. */
const tidy = (p: string) => p.trim().replace(/[.:]+$/, '').replace(LINE, '').replace(/^\/([c-h])\//, (_, d) => `${d.toUpperCase()}:/`)

/** The whole text is one name. Spaces are fine then. */
export function named(text: string): Named | undefined {
  const all = text.trim(), at = all.match(LINE), name = at ? all.slice(0, -at[0].length) : all
  // Two slashes at the start lead to another computer, which must not be asked.
  if (isFolder(name)) return at ? { name, line: Number(at[1] ?? at[2]) } : { name }
  if (name.length > 300 || /^[\\/]{2}|[\n<>"|?*]|:\/\//.test(name) || !/[^\\/]\.[A-Za-z][A-Za-z0-9]{0,9}$/.test(name) || /:/.test(name.replace(/^[A-Za-z]:(?=[\\/])/, ''))) return
  return { name, line: at ? Number(at[1] ?? at[2]) : undefined }
}

/** Splits running text at the names in it. */
export function pieces(text: string): (string | (Named & { text: string }))[] {
  const out: (string | (Named & { text: string }))[] = []
  let from = 0
  for (const m of text.matchAll(FILE)) {
    const before = text[m.index - 1] ?? '', after = text[m.index + m[0].length] ?? '', n = named(m[0])
    // Part of an address, or of something longer.
    if (!n || /[\\/@:A-Za-z0-9_-]/.test(before) || /[\\/@]/.test(after)) continue
    if (m.index > from) out.push(text.slice(from, m.index))
    out.push({ ...n, text: m[0] })
    from = m.index + m[0].length
  }
  if (from < text.length) out.push(text.slice(from))
  return out
}

/** `name` as seen from the folder `dir`. Full paths stay as they are. */
export function from(dir: string, name: string): string {
  if (isFull(name)) return name
  const out = dir.split(/[\\/]/).filter(Boolean)
  for (const part of name.split(/[\\/]/)) {
    if (part === '..' && out.length && out.at(-1) !== '..') out.pop()
    else if (part !== '.' && part) out.push(part)
  }
  return (dir[0] === '/' ? '/' : '') + out.join('/')
}
