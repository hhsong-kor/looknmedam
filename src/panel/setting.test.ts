// 저장소에 두는 설정의 읽기·저장 (화면 없이)
import { assert, test } from 'orca/testing'
import { storedSetting } from './setting'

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

/** 읽기가 곧 끝나는지 본다. 끝나지 않는 약속을 그냥 기다리면 테스트가 실패하지 않고 멈춘다 (러너의 제한 시간까지) → 1초 뒤에 실패로 끝낸다 */
function soon<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, fail) => {
    timer = setTimeout(() => fail(new Error('읽기가 끝나지 않는다')), 1_000)
  })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

test('설정 저장: 화면을 먼저 바꾸고 저장하며, 저장하지 못해도 실패하지 않는다', async () => {
  const { log, use } = fakeStorage()
  await storedSetting<string>('size', use).save('large')
  assert.deepEqual(log, ['화면 large', '저장 size=large'])
})

test('설정 읽기: 못 읽으면 지금 값을 그대로 둔다 (기본값으로 되돌려 그리지 않는다)', async () => {
  const { reads, log, use } = fakeStorage()
  const first = storedSetting('order', use).load()
  reads[0].fail()
  await soon(first)
  assert.deepEqual(log, [])
})

test('설정 읽기: 읽는 사이에 사람이 값을 바꿨으면 읽은 옛 값을 버린다 (느린 읽기가 방금 고른 값을 덮지 않는다)', async () => {
  const { reads, log, use } = fakeStorage()
  const size = storedSetting<string>('size', use)
  const slow = size.load()
  await size.save('고른 크기')
  log.length = 0
  reads[0].ok('옛 크기')
  await soon(slow)
  assert.deepEqual(log, [])
  // 바꾼 뒤에 시작한 읽기는 쓴다
  const later = size.load()
  reads[1].ok('새 크기')
  await soon(later)
  assert.deepEqual(log, ['화면 새 크기'])
})

test('설정 읽기: 겹친 읽기가 거꾸로 끝나도 마지막에 시작한 것만 쓴다 (옛 값이 남지 않는다)', async () => {
  const { reads, log, use } = fakeStorage()
  const view = storedSetting<string>('view', use)
  const loads = [view.load(), view.load()]
  reads[1].ok('새 색')
  reads[0].ok('옛 색')
  await soon(Promise.all(loads))
  assert.deepEqual(log, ['화면 새 색'])
})

test('설정 읽기: 저장하면 읽던 것을 버리고 기다리던 쪽을 놓아준다', async () => {
  const { reads, log, use } = fakeStorage()
  const layout = storedSetting<string>('layout', use)
  const waiting = layout.load()
  await layout.save('flat')
  await soon(waiting) // 읽기가 끝나지 않았어도 끝난다
  reads[0].ok('groups')
  await Promise.resolve()
  assert.deepEqual(log, ['화면 flat', '저장 layout=flat'])
})
