import assert from 'node:assert/strict'
import { test } from 'node:test'
import { read } from '../src/lib/markdown.ts'

const kinds = (t: string) => JSON.stringify(read(t)).match(/"type":"(del|strong|codespan|link)"/g) ?? []
test('one ~ is a range, and only two cross something out', () => {
  assert.deepEqual(kinds('1~2회, 3~4회 정도'), [])
  assert.deepEqual(kinds('약 ~14번을 고친 뒤 9회에 최소 ~20달러, **~5~ 굵게**'), ['"type":"strong"'])
  assert.deepEqual(kinds('~~지움~~ 그리고 1~2, 3~4'), ['"type":"del"'])
  assert.match(JSON.stringify(read('1~2회, 3~4회')), /1~2회, 3~4회/)
})
