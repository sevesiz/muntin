/** The editor itself. Loaded only when a file is opened. */
import { indentWithTab } from '@codemirror/commands'
import { indentUnit, LanguageDescription, syntaxHighlighting } from '@codemirror/language'
import { languages } from '@codemirror/language-data'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { classHighlighter } from '@lezer/highlight'
import { basicSetup } from 'codemirror'
import type { Buffer } from './files.svelte'

const look = EditorView.theme({
  '&': { height: '100%', fontSize: '13.5px', backgroundColor: 'var(--bg)', color: 'var(--ink)' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6', fontVariantLigatures: 'none' },
  '&.cm-focused': { outline: 'none' },
  '.cm-content': { caretColor: 'var(--ink)' }, '.cm-cursor': { borderLeftColor: 'var(--ink)' },
  '.cm-gutters': { backgroundColor: 'var(--bg)', color: 'var(--dim)', border: '0' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--soft) 70%, transparent)' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--accent) 28%, transparent) !important' },
  '.cm-panels, .cm-tooltip': { backgroundColor: 'var(--panel)', color: 'var(--ink)', borderColor: 'var(--line) !important' },
  '.cm-button': { backgroundImage: 'none', backgroundColor: 'var(--soft)', border: '1px solid var(--line)', color: 'var(--ink)' },
  '.cm-textfield': { backgroundColor: 'var(--bg)', border: '1px solid var(--line)', color: 'var(--ink)' },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in srgb, var(--wait) 35%, transparent)' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--soft)', border: '0', color: 'var(--dim)' },
  '.tok-keyword, .tok-operatorKeyword': { color: 'var(--accent)' }, '.tok-string, .tok-string2': { color: 'var(--add)' }, '.tok-comment': { color: 'var(--dim)', fontStyle: 'italic' },
  '.tok-number, .tok-bool, .tok-atom': { color: 'var(--wait)' }, '.tok-typeName, .tok-className': { fontWeight: '600' }, '.tok-heading': { fontWeight: '700' }, '.tok-link': { textDecoration: 'underline' }, '.tok-invalid': { color: 'var(--del)' },
})

export function edit(into: HTMLElement, b: Buffer, line?: number) {
  const language = new Compartment()
  const tabs = /^\t/m.test(b.text), two = /^ {2}\S/m.test(b.text)
  const fresh = !b.state, version = b.version
  const state = b.state ?? EditorState.create({ doc: b.text, extensions: [
    keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => (void b.save(), true) }]),
    basicSetup, keymap.of([indentWithTab]), indentUnit.of(tabs ? '\t' : two ? '  ' : '    '), syntaxHighlighting(classHighlighter), look, language.of([]),
    EditorView.updateListener.of((u) => { if (b.version !== version) return; b.state = u.state; if (u.docChanged) b.dirty = !u.state.doc.eq(b.saved!) }),
  ] })
  b.state = state
  b.saved ??= state.doc
  const view = new EditorView({ state, parent: into })
  if (fresh) void LanguageDescription.matchFilename(languages, b.path)?.load().then((l) => view.dispatch({ effects: language.reconfigure(l) }), () => {})
  // A reload after Claude edits the file must not take the cursor out of a message.
  if (document.activeElement === document.body && !line) view.focus()
  if (line) {
    const at = view.state.doc.line(Math.min(line, view.state.doc.lines)).from
    view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: 'center' }) })
    into.classList.add('found')
  } else requestAnimationFrame(() => { view.scrollDOM.scrollTop = b.top })
  // After a reload, the text in this view is out of date.
  return () => { if (b.version === version) b.state = view.state; b.top = view.scrollDOM.scrollTop; view.destroy() }
}
