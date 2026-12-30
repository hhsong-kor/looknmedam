// 책갈피: src/worker.ts 를 가짜 Orca 위에서 돌린다 (저장, 닫기·이어 열기, 재시작, 저장소 읽기 실패)
import { assert, hostError, mockHost, mountWorker, test, type MockHost } from 'orca/testing'
import { MAX_PINS, type Pin } from './pins'
import type { Snapshot } from './protocol'
import * as main from './worker'
import { CLI } from './worker/config'

CLI.run = async () => ({ ok: false, reason: 'none', message: '' })

const T0 = Date.now()
const DAY = 86_400_000
const WS = {
  workspaces: ['w1', 'w2'].map((id) => ({
    id, kind: 'worktree', name: `이름-${id}`, path: '/x', branch: 'main', hostId: 'local', project: '가게', projectId: 'shop',
    status: { state: 'working', unread: false, terminalCount: 1, lastActivityAt: 1 }
  })),
  truncated: false
}
type Agent = { terminalId: string | null; title: string; agent: string; state: string; stateStartedAt: number; sessionId?: string }
const agent = (terminalId: string | null, sessionId: string | undefined, state = 'done', at = T0, name = 'claude'): Agent => ({
  terminalId, title: `제목 ${sessionId}`, agent: name, state, stateStartedAt: at, ...(sessionId ? { sessionId } : {})
})
type State = { agents: Agent[]; terms: string[] }
function pinHost(state: State, storage: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): MockHost {
  return mockHost({
    results: {
      'workspace.list': WS,
      'agents.list': (p: { workspaceId?: string }) => ({ agents: p?.workspaceId === 'w1' ? state.agents : [] }),
      'terminal.list': (p: { workspaceId: string }) => ({ terminals: p.workspaceId === 'w1' ? state.terms.map((id) => ({ id })) : [], truncated: false }),
      'terminal.focus': { focused: true },
      'workspace.open': { opened: true },
      'agent.listSessions': { sessions: [], truncated: false },
      ...extra
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    storage: { locale: 'ko-KR', prefs: { keepDays: 7, notifyWaiting: true, notifyDone: false }, ...storage } as any
  })
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const paramsOf = (h: MockHost, method: string): any[] => h.calls.filter((c) => c.method === method).map((c) => c.params)
const stored = (h: MockHost) => ((h.data().storage.pins ?? []) as Pin[]).map((p) => p.sessionId)
const ids = (s: Snapshot) => s.pins?.map((p) => p.sessionId)
const saved = (sessionId: string, more: Partial<Pin> = {}): Pin => ({ sessionId, agent: 'claude', title: `저장한 ${sessionId}`, workspaceId: 'w1', workspaceName: '이름-w1', ...more })

test('책갈피: 세션 id 로 저장하고, 상태가 바뀌어도 꽂은 순서 그대로다', async () => {
  const state: State = { agents: [agent('t1', 'a'), agent('t2', 'b', 'working'), agent('t3', 'c')], terms: ['t1', 't2', 't3'] }
  const h = pinHost(state)
  const worker = await mountWorker(main, { host: h })
  const first = await worker.request('sessions.get')
  assert.deepEqual(first.pins, [])
  assert.equal(first.rows.find((r) => r.key === 't1')?.sessionId, 'a') // 꽂을 수 있는 줄에는 세션 id 가 온다
  for (const sessionId of ['c', 'a', 'b']) assert.deepEqual(await worker.request('pins.set', { sessionId, on: true }), { ok: true })
  assert.deepEqual(stored(h), ['c', 'a', 'b'])
  assert.deepEqual((h.data().storage.pins as Pin[])[0], { sessionId: 'c', agent: 'claude', title: '제목 c', workspaceId: 'w1', workspaceName: '이름-w1', project: '가게' })
  state.agents = [agent('t1', 'a', 'working', T0 + 5), agent('t2', 'b', 'done', T0 + 5), agent('t3', 'c', 'blocked', T0 + 5)]
  const snap = await worker.request('sessions.refresh')
  assert.deepEqual(snap.pins?.map((p) => [p.sessionId, p.key]), [['c', 't3'], ['a', 't1'], ['b', 't2']])
  assert.equal(snap.counts.all, 3) // 탭 개수에는 그대로 든다
  // 빼고 되돌리면 원래 자리
  await worker.request('pins.set', { sessionId: 'a', on: false })
  assert.deepEqual(stored(h), ['c', 'b'])
  await worker.request('pins.set', { sessionId: 'a', on: true, at: 1 })
  assert.deepEqual(stored(h), ['c', 'a', 'b'])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('책갈피: 7일이 지난 완료도 꽂은 것은 남고, 꽂은 세션은 × 요청이 와도 지우지 않는다', async () => {
  const state: State = { agents: [agent('t1', 'a', 'done', T0 - 9 * DAY), agent('t2', 'b', 'done', T0 - 9 * DAY)], terms: ['t1', 't2'] }
  const worker = await mountWorker(main, { host: pinHost(state, { pins: [saved('a')] }) })
  let snap = await worker.request('sessions.get')
  assert.deepEqual(snap.rows.map((r) => r.key), ['t1'])
  assert.equal(snap.pins?.[0].key, 't1')
  await worker.request('session.hide', { key: 't1' })
  snap = await worker.request('sessions.get')
  assert.deepEqual(snap.rows.map((r) => r.key), ['t1'])
  await worker.request('pins.set', { sessionId: 'a', on: false })
  assert.deepEqual((await worker.request('sessions.get')).rows, []) // 빼면 보관 기간을 다시 따른다
  await worker.deactivate()
})

test('책갈피: 탭을 닫아도 줄이 남고 최근에 닫은 세션 칸에는 겹쳐 나오지 않으며, 이어 열면 같은 자리로 돌아온다', async () => {
  const state: State = { agents: [agent('t1', 'a'), agent('t2', 'b')], terms: ['t1', 't2'] }
  const h = pinHost(state, {}, { 'agent.resume': () => { state.terms.push('t9'); return { terminalId: 't9', started: true } } })
  const worker = await mountWorker(main, { host: h })
  await worker.request('sessions.get')
  await worker.request('pins.set', { sessionId: 'a', on: true })
  await worker.request('pins.set', { sessionId: 'b', on: true })
  state.agents = [agent('t2', 'b')]
  state.terms = ['t2']
  let snap = await worker.request('sessions.refresh')
  assert.deepEqual(snap.pins?.map((p) => [p.sessionId, p.key, p.open]), [['a', undefined, 'resume'], ['b', 't2', undefined]])
  assert.equal(snap.pins?.[0].title, '제목 a')
  assert.deepEqual(snap.closed, [])
  assert.deepEqual(await worker.request('pins.open', { sessionId: 'a' }), { ok: true })
  assert.deepEqual(paramsOf(h, 'agent.resume'), [{ workspaceId: 'w1', agent: 'claude', sessionId: 'a' }])
  assert.equal(paramsOf(h, 'terminal.focus').at(-1).terminalId, 't9')
  // 에이전트가 아직 상태를 알리지 않아 줄이 없는 동안은 '열림' 이고, 또 누르면 그 탭으로만 간다
  snap = await worker.request('sessions.refresh')
  assert.equal(snap.pins?.[0].open, 'opened')
  await worker.request('pins.open', { sessionId: 'a' })
  assert.equal(paramsOf(h, 'agent.resume').length, 1)
  // 새 터미널 id 로 나타나도 같은 자리의 같은 책갈피다
  state.agents = [agent('t9', 'a', 'working', T0 + 9), agent('t2', 'b')]
  snap = await worker.request('sessions.refresh')
  assert.deepEqual(snap.pins?.map((p) => [p.sessionId, p.key]), [['a', 't9'], ['b', 't2']])
  assert.deepEqual(stored(h), ['a', 'b'])
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('책갈피: 이어 연 탭을 에이전트가 뜨기 전에 닫으면 다시 이어 열기로 돌아온다', async () => {
  const state: State = { agents: [], terms: [] }
  const h = pinHost(state, { pins: [saved('a')] }, { 'agent.resume': () => { state.terms = ['t9']; return { terminalId: 't9', started: true } } })
  const worker = await mountWorker(main, { host: h })
  await worker.request('sessions.get')
  await worker.request('pins.open', { sessionId: 'a' })
  assert.equal((await worker.request('sessions.refresh')).pins?.[0].open, 'opened')
  state.terms = []
  assert.equal((await worker.request('sessions.refresh')).pins?.[0].open, 'resume')
  await worker.deactivate()
})

test('책갈피: 하루가 지나도 남고, 다시 시작한 뒤 터미널 id 가 달라져도 같은 세션에 붙는다', async () => {
  const pins = [saved('old', { title: '한참 전에 닫은 것' }), saved('a')]
  const state: State = { agents: [agent('new-term', 'a', 'working'), agent('other', 'z')], terms: ['new-term', 'other'] }
  const h = pinHost(state, { pins, closed: [{ sessionId: 'old', agent: 'claude', workspaceId: 'w1', workspaceName: 'w', title: 'x', closedAt: T0 - 2 * DAY }] })
  const worker = await mountWorker(main, { host: h })
  const snap = await worker.request('sessions.get')
  assert.deepEqual(snap.pins?.map((p) => [p.sessionId, p.key, p.open]), [['old', undefined, 'resume'], ['a', 'new-term', undefined]])
  assert.deepEqual(stored(h), ['old', 'a'])
  await worker.deactivate()
})

test('책갈피: 같은 탭에서 새 대화를 시작하면(/clear) 새 대화에 붙이지 않고, 꽂아 둔 대화를 이어 열 수 있게 둔다', async () => {
  const state: State = { agents: [agent('t1', 'a')], terms: ['t1'] }
  const worker = await mountWorker(main, { host: pinHost(state) })
  await worker.request('sessions.get')
  await worker.request('pins.set', { sessionId: 'a', on: true })
  await worker.emit('agent.status.changed', { workspaceId: 'w1', workspaceListId: 'w1', paneKey: 'p1', terminalId: 't1', state: 'working', receivedAt: T0 + 10, sessionId: 'b' })
  const snap = await worker.request('sessions.get')
  assert.deepEqual(snap.pins?.map((p) => [p.sessionId, p.key, p.open]), [['a', undefined, 'resume']])
  assert.equal(snap.rows[0].sessionId, 'b')
  await worker.deactivate()
})

test('책갈피: 같은 탭에서 세션 id 를 주지 않는 다른 에이전트를 띄우면 앞 세션의 책갈피를 붙이지 않는다', async () => {
  const state: State = { agents: [agent('t1', 'a')], terms: ['t1'] }
  const worker = await mountWorker(main, { host: pinHost(state, { pins: [saved('a')] }) })
  await worker.request('sessions.get')
  state.agents = [agent('t1', undefined, 'working', T0 + 5, 'aider')]
  const snap = await worker.request('sessions.refresh')
  assert.equal(snap.pins?.[0].key, undefined)
  assert.equal(snap.rows[0].sessionId, undefined)
  await worker.deactivate()
})

test('책갈피: 세션 id 를 모르는 줄은 꽂을 수 없고, 목록에 없는 세션은 거절한다', async () => {
  const h = pinHost({ agents: [agent('t1', undefined)], terms: ['t1'] })
  const worker = await mountWorker(main, { host: h })
  assert.equal((await worker.request('sessions.get')).rows[0].sessionId, undefined)
  assert.deepEqual(await worker.request('pins.set', { sessionId: 'nope', on: true }), { ok: false, reason: 'gone' })
  assert.deepEqual(stored(h), [])
  await worker.deactivate()
})

test(`책갈피: ${MAX_PINS}개까지. 넘으면 거절하고 꽂아 둔 것은 그대로 둔다`, async () => {
  const pins = Array.from({ length: MAX_PINS }, (_, i) => saved(`p${i}`))
  const h = pinHost({ agents: [agent('t1', 'a')], terms: ['t1'] }, { pins })
  const worker = await mountWorker(main, { host: h })
  await worker.request('sessions.get')
  assert.deepEqual(await worker.request('pins.set', { sessionId: 'a', on: true }), { ok: false, reason: 'full' })
  assert.deepEqual(stored(h), pins.map((p) => p.sessionId))
  await worker.request('pins.set', { sessionId: 'p3', on: false })
  assert.deepEqual(await worker.request('pins.set', { sessionId: 'a', on: true }), { ok: true })
  assert.equal(stored(h).at(-1), 'a')
  await worker.deactivate()
})

test('책갈피: 채팅은 닫히면 워크스페이스를 열 뿐 agent.resume 을 부르지 않는다', async () => {
  const state: State = { agents: [agent(null, 'chat-1')], terms: [] }
  const h = pinHost(state)
  const worker = await mountWorker(main, { host: h })
  await worker.request('sessions.get')
  await worker.request('pins.set', { sessionId: 'chat-1', on: true })
  assert.equal((h.data().storage.pins as Pin[])[0].chat, true)
  state.agents = []
  assert.equal((await worker.request('sessions.refresh')).pins?.[0].open, 'workspace')
  assert.deepEqual(await worker.request('pins.open', { sessionId: 'chat-1' }), { ok: true })
  assert.deepEqual(paramsOf(h, 'workspace.open').at(-1), { workspaceId: 'w1' })
  assert.equal(paramsOf(h, 'agent.resume').length, 0)
  await worker.deactivate()
})

test('책갈피: 열지 못하면 ok:false 이고 책갈피는 그대로다. 워크스페이스가 없어졌으면 열 수 없다고 알린다', async () => {
  const h = pinHost({ agents: [], terms: [] }, { pins: [saved('a'), saved('b', { workspaceId: 'gone' })] }, { 'agent.resume': () => { throw hostError('action_failed', '/Users/someone/path') } })
  const worker = await mountWorker(main, { host: h })
  assert.deepEqual((await worker.request('sessions.get')).pins?.map((p) => p.open), ['resume', 'none'])
  assert.deepEqual(await worker.request('pins.open', { sessionId: 'a' }), { ok: false })
  assert.ok(!worker.logs.some((l) => l.includes('/Users/')))
  assert.deepEqual(stored(h), ['a', 'b'])
  await worker.deactivate()
})

test('책갈피: 워크스페이스를 못 읽은 동안에는 닫혔다고 하지 않는다', async () => {
  let failing = true
  const state: State = { agents: [agent('t1', 'a')], terms: ['t1'] }
  const h = pinHost(state, { pins: [saved('a')] }, {
    'agents.list': (p: { workspaceId?: string }) => {
      if (failing) throw hostError('rate_limited', 'x', 10)
      return { agents: p?.workspaceId === 'w1' ? state.agents : [] }
    }
  })
  const worker = await mountWorker(main, { host: h })
  assert.equal((await worker.request('sessions.get')).pins?.[0].open, 'checking')
  failing = false
  assert.equal((await worker.request('sessions.refresh')).pins?.[0].key, 't1')
  await worker.deactivate()
})

test('책갈피 저장소: 읽지 못하면 빈 목록으로 덮어쓰지 않고, 꽂기도 거절하며, 읽히면 되살아난다', async () => {
  let failing = true
  const h: MockHost = pinHost({ agents: [agent('t1', 'a')], terms: ['t1'] }, { pins: [saved('old')] }, {
    'storage.get': (p: { key: string }) => {
      if (failing && p.key === 'pins') throw hostError('internal', 'disk')
      return { value: (h.data().storage as Record<string, unknown>)[p.key] ?? null }
    }
  })
  const worker = await mountWorker(main, { host: h })
  let snap = await worker.request('sessions.get')
  assert.equal(snap.pins, null)
  assert.equal(snap.rows[0].sessionId, undefined) // 그동안은 리본도 없다
  assert.deepEqual(await worker.request('pins.set', { sessionId: 'a', on: true }), { ok: false, reason: 'storage' })
  assert.deepEqual(stored(h), ['old'])
  failing = false
  snap = await worker.request('sessions.refresh')
  assert.deepEqual(ids(snap), ['old'])
  await worker.request('pins.set', { sessionId: 'a', on: true })
  assert.deepEqual(stored(h), ['old', 'a'])
  await worker.deactivate()
})

test('책갈피 저장소: 쓰지 못하면 거절하고 화면의 책갈피도 바꾸지 않는다', async () => {
  const h = pinHost({ agents: [agent('t1', 'a'), agent('t2', 'b')], terms: ['t1', 't2'] }, { pins: [saved('b')] }, {
    'storage.set': (p: { key: string }) => {
      if (p.key === 'pins') throw hostError('internal', 'disk')
      return {}
    }
  })
  const worker = await mountWorker(main, { host: h })
  await worker.request('sessions.get')
  assert.deepEqual(await worker.request('pins.set', { sessionId: 'a', on: true }), { ok: false, reason: 'storage' })
  assert.deepEqual(await worker.request('pins.set', { sessionId: 'b', on: false }), { ok: false, reason: 'storage' })
  assert.deepEqual(ids(await worker.request('sessions.get')), ['b'])
  await worker.deactivate()
})

test('책갈피: 닫힌 것을 빼면 하루 안에는 최근에 닫은 세션 칸에 나오고, 되돌리면 다시 책갈피로만 보인다', async () => {
  const state: State = { agents: [agent('t1', 'a')], terms: ['t1'] }
  const worker = await mountWorker(main, { host: pinHost(state, { pins: [saved('a')] }) })
  await worker.request('sessions.get')
  state.agents = []
  state.terms = []
  assert.deepEqual((await worker.request('sessions.refresh')).closed, [])
  await worker.request('pins.set', { sessionId: 'a', on: false })
  assert.deepEqual((await worker.request('sessions.get')).closed?.map((c) => c.sessionId), ['a'])
  await worker.request('pins.set', { sessionId: 'a', on: true, at: 0 }) // 줄이 없어도 방금 뺀 것은 되돌릴 수 있다
  const snap = await worker.request('sessions.get')
  assert.deepEqual([ids(snap), snap.closed], [['a'], []])
  await worker.deactivate()
})

test('책갈피: 연달아 누르면 차례대로 저장하고, 한꺼번에 눌러도 한 번만 이어 연다', async () => {
  const state: State = { agents: ['a', 'b', 'c'].map((s, i) => agent(`t${i}`, s)), terms: ['t0', 't1', 't2'] }
  const h = pinHost(state, {}, { 'agent.resume': async () => { await new Promise((r) => setTimeout(r, 30)); return { terminalId: 't9', started: true } } })
  const worker = await mountWorker(main, { host: h })
  await worker.request('sessions.get')
  await Promise.all(['a', 'b', 'c'].map((sessionId) => worker.request('pins.set', { sessionId, on: true })))
  assert.deepEqual(stored(h), ['a', 'b', 'c'])
  state.agents = []
  state.terms = []
  await worker.request('sessions.refresh')
  assert.deepEqual(await Promise.all([worker.request('pins.open', { sessionId: 'a' }), worker.request('pins.open', { sessionId: 'a' })]), [{ ok: true }, { ok: true }])
  assert.equal(paramsOf(h, 'agent.resume').length, 1)
  await worker.deactivate()
})

test('책갈피: 같은 세션이 두 탭에 있으면 누른 탭에 붙고, 지운 탭의 줄을 되살리지 않는다', async () => {
  const state: State = { agents: [agent('t1', 'a'), agent('t2', 'a', 'working', T0 + 5)], terms: ['t1', 't2'] }
  const worker = await mountWorker(main, { host: pinHost(state) })
  await worker.request('sessions.get')
  await worker.request('pins.set', { sessionId: 'a', on: true, key: 't2' })
  assert.equal((await worker.request('sessions.refresh')).pins?.[0].key, 't2')
  await worker.request('pins.set', { sessionId: 'a', on: false })
  // 다른 세션의 줄을 대면 따르지 않는다. 줄을 대지 않으면 보이는 줄에 붙는다
  await worker.request('session.hide', { key: 't1' })
  await worker.request('pins.set', { sessionId: 'a', on: true, key: 'no-such' })
  const snap = await worker.request('sessions.get')
  assert.equal(snap.pins?.[0].key, 't2')
  assert.deepEqual(snap.rows.map((r) => r.key), ['t2'])
  await worker.deactivate()
})

test('책갈피: 같은 탭에서 같은 종류의 에이전트가 새로 떴는데 세션 id 를 아직 모르면 앞 세션의 책갈피를 붙이지 않는다', async () => {
  const state: State = { agents: [agent('t1', 'a')], terms: ['t1'] }
  const worker = await mountWorker(main, { host: pinHost(state, { pins: [saved('a')] }) })
  await worker.request('sessions.get')
  state.agents = [agent('t1', undefined)] // 같은 상태에서 id 만 빠졌으면 같은 세션이다
  assert.equal((await worker.request('sessions.refresh')).pins?.[0].key, 't1')
  state.agents = [agent('t1', undefined, 'working', T0 + 5)]
  let snap = await worker.request('sessions.refresh')
  assert.deepEqual([snap.pins?.[0].key, snap.rows[0].sessionId], [undefined, undefined])
  state.agents = [agent('t1', 'a', 'working', T0 + 5)] // 같은 세션으로 확인되면 돌아온다
  snap = await worker.request('sessions.refresh')
  assert.equal(snap.pins?.[0].key, 't1')
  await worker.deactivate()
})

test('책갈피: 이어 연 탭에 에이전트가 끝내 뜨지 않으면 다시 이어 열 수 있고, 탭으로 못 가면 워크스페이스를 연다', async () => {
  const state: State = { agents: [], terms: [] }
  const h = pinHost(state, { pins: [saved('a')] }, { 'terminal.focus': { focused: false }, 'agent.resume': () => { state.terms = ['t9']; return { terminalId: 't9', started: true } } })
  const worker = await mountWorker(main, { host: h })
  await worker.request('sessions.get')
  await worker.request('pins.open', { sessionId: 'a' })
  const opens = paramsOf(h, 'workspace.open').length
  assert.deepEqual(await worker.request('pins.open', { sessionId: 'a' }), { ok: true })
  assert.equal(paramsOf(h, 'agent.resume').length, 1)
  assert.equal(paramsOf(h, 'workspace.open').length, opens + 1)
  const realNow = Date.now
  Date.now = () => realNow() + 31_000
  try {
    assert.deepEqual(await worker.request('pins.open', { sessionId: 'a' }), { ok: true })
  } finally {
    Date.now = realNow
  }
  assert.equal(paramsOf(h, 'agent.resume').length, 2)
  await worker.deactivate()
})
