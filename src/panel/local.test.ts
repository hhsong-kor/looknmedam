// localStorage 읽기·쓰기 (쓸 수 없는 환경 포함)
import { assert, test } from 'orca/testing'
import { readLocal, readLocalJson, writeLocal } from './local'

const use = (localStorage: unknown) => Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true })

test('localStorage: 적은 것을 읽고, 없거나 깨진 JSON 은 null 이다', () => {
  const kept = new Map<string, string>()
  use({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) })
  writeLocal('a', '{"x":1}')
  writeLocal('b', '{')
  assert.equal(readLocal('a'), '{"x":1}')
  assert.deepEqual(readLocalJson('a'), { x: 1 })
  assert.equal(readLocalJson('b'), null)
  assert.deepEqual([readLocal('c'), readLocalJson('c')], [null, null])
})

test('localStorage: 막힌 환경에서도 예외 없이 없는 것으로 친다', () => {
  const blocked = () => { throw new Error('blocked') }
  use({ getItem: blocked, setItem: blocked })
  writeLocal('a', '1')
  assert.deepEqual([readLocal('a'), readLocalJson('a')], [null, null])
})
