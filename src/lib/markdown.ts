import { Marked, type Token } from 'marked'

/** One ~ often stands for "to" or "about", as in 1~2. Only ~~two~~ cross something out. */
const reader = new Marked({ gfm: true, tokenizer: { del(src) { return /^~~(?!~)/.test(src) ? false : undefined } } })
export const read = (text: string): Token[] => reader.lexer(text)
