import assert from 'node:assert/strict'
import { test } from 'node:test'
import { from, named, pieces, places } from '../src/lib/paths.ts'

const found = (t: string) => pieces(t).flatMap((p) => (typeof p === 'string' ? [] : [p.line ? `${p.name}@${p.line}` : p.name]))
test('finds file names in running text, also with Korean around them', () => {
  assert.deepEqual(found('README.md를 고치고 docs/plan.ko.md에 적었습니다.'), ['README.md', 'docs/plan.ko.md'])
  assert.deepEqual(found('See src/lib/store.svelte.ts:42 and C:\\Nerin\\CLAUDE.md, then ./a.py.'), ['src/lib/store.svelte.ts@42', 'C:\\Nerin\\CLAUDE.md', './a.py'])
  assert.deepEqual(found('(notes.md)'), ['notes.md'])
  assert.deepEqual(found('문서/계획.md 참고'), ['문서/계획.md'])
})
test('leaves versions and addresses alone', () => {
  assert.deepEqual(found('Version 0.1.8 costs 3.5 at https://github.com/a/b.md'), [])
  assert.deepEqual(found('\\\\server\\share\\x.md //server/share/x.md'), [])
})
test('nothing of the text gets lost', () => {
  for (const t of ['README.md를 고치고 docs/a.md', 'a', '', 'x.md', '끝 x.md 끝']) assert.equal(pieces(t).map((p) => (typeof p === 'string' ? p : p.text)).join(''), t)
})
test('a whole name may contain spaces and a line', () => {
  assert.deepEqual(named('My notes/to do.md#L7'), { name: 'My notes/to do.md', line: 7 })
  assert.deepEqual(named('src/a.ts:10-20'), { name: 'src/a.ts', line: 10 })
  for (const t of ['npm run dev', '\\\\host\\x.md', '//host/x.md', 'https://a.b/c.md', 'a.b.c()', '*.md', 'file:x.md']) assert.equal(named(t), undefined, t)
})
test('a name in a page is found from the folder of that page', () => {
  assert.equal(from('docs/a', '../plan.md'), 'docs/plan.md')
  assert.equal(from('docs', './x.md'), 'docs/x.md')
  assert.equal(from('', '../x.md'), '../x.md')
  assert.equal(from('docs', 'C:\\x\\y.md'), 'C:\\x\\y.md')
})
test('a folder is named by a full path or a slash at the end', () => {
  for (const t of ['C:\\dev\\my hunt\\', 'C:\\dev\\hunt', 'activemq-poc\\repro\\', 'src/', '~/notes']) assert.deepEqual(named(t), { name: t })
  for (const t of ['C:\\', '/', 'and/or', '//host/x/', '\\\\host\\x\\', '/no/bin/', 'https://a.b/']) assert.equal(named(t), undefined, t)
})
test('finds full paths in commands, output and messages', () => {
  assert.deepEqual(places('cd "C:\\Users\\me\\깃허브 OSS\\hunt" && python poc/run.py > /c/temp/out.txt'), ['C:\\Users\\me\\깃허브 OSS\\hunt', 'C:/temp/out.txt'])
  assert.deepEqual(places('C:\\a b\\x.md\nC:\\c\\y.ts:12: let z'), ['C:\\a b\\x.md', 'C:\\c\\y.ts'])
  assert.deepEqual(places('파일은 `C:\\a\\깃허브 OSS\\hunt\\`에 있습니다.'), ['C:\\a\\깃허브 OSS\\hunt\\'])
  assert.deepEqual(places('cd /Users/me/dev/app && cat "/Users/me/My notes/a.md" /clear/x https://a.b/home/x'), ['/Users/me/dev/app', '/Users/me/My notes/a.md'])
  assert.deepEqual(places('{"path":"C:\\\\dev\\\\x"} https://a.b/c/d'), ['C:\\dev\\x'])
})
test('a full path on a Mac', () => {
  assert.deepEqual(found('Saved /Users/me/dev/app/README.md:3, not /clear or /no/such.md.'), ['/Users/me/dev/app/README.md@3'])
  for (const t of ['/Users/me/dev', '/tmp/my notes/']) assert.deepEqual(named(t), { name: t })
  assert.equal(from('docs', '/Users/me/y.md'), '/Users/me/y.md')
  assert.equal(from('/Users/me/docs', '../y.md'), '/Users/me/y.md')
})
