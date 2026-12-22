/** Finds what may be the name of a file in what an agent writes. Whether it exists is looked up later. */
export type Named = { name: string; line?: number }

const LINE = /(?::(\d+)(?:[-:]\d+)?|#L(\d+)(?:-L?\d+)?)$/
/** A drive, ~ or dots, then folders, then a name with an ending. */
const FILE = /(?:[A-Za-z]:[\\/]|~[\\/]|(?:\.{1,2}[\\/])+)?(?:[\p{L}\p{N}_@+.()[\]-]+[\\/])*[\p{L}\p{N}_@+-][\p{L}\p{N}_@+.-]*\.[A-Za-z][A-Za-z0-9]{0,9}(?![A-Za-z0-9])(?::\d+(?:[-:]\d+)?|#L\d+(?:-L?\d+)?)?/gu

/** The whole text is one name. Spaces are fine then. */
export function named(text: string): Named | undefined {
  const all = text.trim(), at = all.match(LINE), name = at ? all.slice(0, -at[0].length) : all
  // Two slashes at the start lead to another computer, which must not be asked.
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
  if (/^([A-Za-z]:|~)[\\/]/.test(name)) return name
  const out = dir.split(/[\\/]/).filter(Boolean)
  for (const part of name.split(/[\\/]/)) {
    if (part === '..' && out.length && out.at(-1) !== '..') out.pop()
    else if (part !== '.' && part) out.push(part)
  }
  return out.join('/')
}
