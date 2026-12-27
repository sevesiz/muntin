/** Which settings go to Documents\Muntin\settings.json. The rest name sessions and places on this computer. */
const local = ['pinned', 'workspaces', 'options', 'todos', 'side', 'sideWidth', 'manager', 'work', 'news', 'moved', 'cloudFolders']

type Settings = Record<string, unknown>
export const toFile = (prefs: Settings): string => JSON.stringify(Object.fromEntries(Object.entries(prefs).filter(([k]) => !local.includes(k))), null, 2) + '\n'

const plain = (v: unknown): v is Settings => typeof v === 'object' && v !== null && !Array.isArray(v)
/** The file can be edited by hand or come from another version, so only values of the expected kind are taken. */
export function fromFile(text: string, now: Settings, choices: Record<string, string[]> = {}): Settings {
  const file: unknown = JSON.parse(text)
  if (!plain(file)) throw new Error('settings.json holds no settings')
  const out: Settings = {}
  for (const [k, was] of Object.entries(now)) {
    const v = file[k]
    if (local.includes(k) || v === undefined) continue
    if (choices[k] ? choices[k].includes(v as string) : k === 'prompts' ? false : plain(was) ? false : !Array.isArray(was) && typeof v === typeof was) out[k] = v
    else if (k === 'prompts' && Array.isArray(v)) out[k] = v.flatMap((p) => (plain(p) && typeof p.name === 'string' && typeof p.text === 'string' ? [{ name: p.name, text: p.text }] : []))
    else if (plain(was) && plain(v)) out[k] = Object.fromEntries(Object.entries(was).map(([n, x]) => [n, typeof v[n] === typeof x ? v[n] : x]))
  }
  return out
}
