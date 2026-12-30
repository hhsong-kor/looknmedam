// 저장소에 두는 설정의 읽기·저장 (화면 없이)
import { assert, test } from 'orca/testing'
import { latestRead } from '../groups'
import { plainRead, storedSetting } from './setting'

/** 읽기를 손으로 끝내는 가짜 저장소 */
function fakeStorage() {
  const reads: { ok(v: unknown): void; fail(): void }[] = []
  const log: string[] = []
  const storage = {
    get: () => new Promise((ok, no) => reads.push({ ok, fail: () => no(new Error('read')) })),
    set: async (key: string, value: unknown) => {
      log.push(`저장 ${key}=${value}`)
      throw new Error('write')
    }
  }
  ;(globalThis as { orca?: unknown }).orca = { storage }
  return { reads, log, use: (v: unknown) => void log.push(`화면 ${v}`) }
}

test('설정 저장: 화면을 먼저 바꾸고 저장하며, 저장하지 못해도 실패하지 않는다', async () => {
  const { log, use } = fakeStorage()
  await storedSetting<string>('size', use).save('large')
  assert.deepEqual(log, ['화면 large', '저장 size=large'])
})

test('설정 읽기: 못 읽으면 지금 값을 두고, failed 를 주면 그 값을 쓴다', async () => {
  const { reads, log, use } = fakeStorage()
  const kept = storedSetting('size', use).load()
  const reset = storedSetting('order', use, plainRead({ failed: null })).load()
  for (const r of reads) r.fail()
  await Promise.all([kept, reset])
  assert.deepEqual(log, ['화면 null'])
})

test('설정 읽기: 읽는 사이에 값을 바꿨을 때, keepOwn 이면 읽은 옛 값을 버리고 아니면 온 대로 쓴다', async () => {
  const { reads, log, use } = fakeStorage()
  const own = storedSetting<string>('view', use, plainRead({ keepOwn: true }))
  const plain = storedSetting<string>('size', use)
  const loads = [own.load(), plain.load()]
  await own.save('고른 색')
  await plain.save('고른 크기')
  log.length = 0
  reads[0].ok('옛 색')
  reads[1].ok('옛 크기')
  await Promise.all(loads)
  assert.deepEqual(log, ['화면 옛 크기'])
  // 바꾼 뒤에 시작한 읽기는 쓴다
  const later = own.load()
  reads[2].ok('새 색')
  await later
  assert.equal(log.at(-1), '화면 새 색')
})

test('설정 읽기: 읽는 방법으로 latestRead 를 넘기면 저장할 때 읽던 것을 버리고 기다리던 쪽을 놓아준다', async () => {
  const { reads, log, use } = fakeStorage()
  const layout = storedSetting<string>('layout', use, latestRead)
  const waiting = layout.load()
  await layout.save('flat')
  await waiting // 읽기가 끝나지 않았어도 끝난다
  reads[0].ok('groups')
  await Promise.resolve()
  assert.deepEqual(log, ['화면 flat', '저장 layout=flat'])
})
