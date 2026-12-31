import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {questions,topics,sources,missing} from '../bank.js'
import {standards} from '../standards.js'

const ids = new Set(), titles = new Set(), used = new Set()
const unique = values => assert.equal(new Set(values).size, values.length)
const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'')
for(const q of questions) {
  assert.match(q.id,/^[a-f0-9]{10}$/)
  assert(!ids.has(q.id) && !titles.has(norm(q.q)), q.q)
  ids.add(q.id); titles.add(norm(q.q))
  assert(topics[q.t] && q.s.length && q.f.trim() && q.q.trim())
  assert.equal(q.a.length,2)
  assert(q.a.every(p=>p.trim()))
  unique(q.a)
  const a = standards[q.id]
  const refs = [...q.s,...a.refs]
  unique(refs)
  for(const i of refs) {
    assert(Number.isInteger(i) && sources[i]?.title, q.id)
    used.add(i)
  }
  for(const [key,min] of Object.entries({oral:50,boundary:22,verify:18,criterion:8})) {
    assert(a[key]?.trim().length >= min && !/TODO|待补充|占位符|undefined|<script/i.test(a[key]), q.id+key)
  }
}
assert.deepEqual(new Set(Object.keys(standards)),ids)
for(const field of ['oral','boundary','verify','criterion']) unique(Object.values(standards).map(a=>a[field]))
unique(sources.slice(1).map(s=>s.url))
for(const s of [...sources.slice(1),missing]) {
  const url=new URL(s.url)
  assert(url.protocol==='https:' && !url.username && !url.password && s.title)
}
assert.equal(used.size,sources.length-1)
if(process.argv.includes('--baseline')) {
  const base=execFileSync('git',['show','dd1f863fb331014e4060b4af3fb4a7889d64f8da:index.html'],{encoding:'utf8'})
  const [old,refs,labels,skipped]=JSON.parse(base.split('topics,missing]=')[1].split(';\n')[0])
  assert.deepEqual(questions.slice(0,old.length),old)
  assert.deepEqual(sources.slice(0,refs.length),refs)
  assert.deepEqual(topics.slice(0,labels.length),labels)
  assert.deepEqual(missing,skipped)
}
console.log({questions:ids.size,answers:Object.keys(standards).length,citations:used.size,topics:topics.length})
