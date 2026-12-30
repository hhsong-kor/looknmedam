// 차례로 돌리기와 타이머 자리 (Orca 없이)
import { assert, test } from 'orca/testing'
import { inTurn, sleep, timerSlot } from './time'

test('inTurn: 온 차례대로 하나씩 돌고, 앞의 일이 실패해도 다음 일은 돈다. 실패는 그 일을 시킨 쪽만 받는다', async () => {
  const turns = inTurn()
  const log: string[] = []
  const work = (name: string, ms: number, fail = false) => async () => {
    log.push(`${name} 시작`)
    await sleep(ms)
    log.push(`${name} 끝`)
    if (fail) throw new Error(name)
    return name
  }
  const first = turns.run(work('a', 20, true))
  const second = turns.run(work('b', 1))
  await assert.rejects(first, /a/)
  assert.equal(await second, 'b')
  assert.deepEqual(log, ['a 시작', 'a 끝', 'b 시작', 'b 끝'])
})

test('inTurn: idle 은 그때까지 시킨 일이 모두 끝나야 끝나고, 일이 실패해도 실패하지 않는다', async () => {
  const turns = inTurn()
  let done = false
  const run = turns.run(async () => {
    await sleep(10)
    done = true
    throw new Error('x')
  })
  run.catch(() => {})
  await turns.idle()
  assert.equal(done, true)
})

test('timerSlot: 다시 맞추면 앞의 것은 버리고, 울리는 때에는 이미 비어 있어 그 안에서 또 맞출 수 있다', async () => {
  const slot = timerSlot()
  const log: string[] = []
  slot.set(() => log.push('버린 것'), 1)
  slot.set(() => {
    log.push(`울림 ${slot.pending}`)
    slot.set(() => log.push('또'), 1)
  }, 1)
  assert.equal(slot.pending, true)
  await sleep(30)
  assert.deepEqual(log, ['울림 false', '또'])
  assert.equal(slot.pending, false)
})

test('timerSlot: clear 뒤에는 다시 맞출 수 있고, stop 뒤에는 맞춰지지 않는다', async () => {
  const slot = timerSlot({ unref: true })
  let rang = 0
  slot.set(() => rang++, 1)
  slot.clear()
  assert.equal(slot.pending, false)
  slot.set(() => rang++, 1)
  await sleep(20)
  assert.equal(rang, 1)
  slot.set(() => rang++, 1)
  slot.stop()
  slot.set(() => rang++, 1)
  assert.equal(slot.pending, false)
  await sleep(20)
  assert.equal(rang, 1)
})
