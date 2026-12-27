// Orca 화면에서 직접 본 완료를 '확인함'으로 내리는 판단 (순수 함수). 자료는 모두 지어낸 값이다
import { assert, test } from 'orca/testing'
import { lookAt, screenOf, viewStep, type Look, type Screen, type Watch } from './seen'
import type { Row } from './sessions'
import type { Layout, Pane } from './tabs'

const DWELL = 1500
const row = (key: string, over: Partial<Row> = {}): Row => ({
  key, terminalId: key, workspaceId: 'w1', workspaceName: 'my-app', title: key, agent: 'claude', state: 'done', since: 1000, dismissed: false, ...over
})
const chat = (key: string, over: Partial<Row> = {}): Row => row(key, { terminalId: null, chat: true, ...over })
const pane = (tabId: string, front: boolean, sure = false): Pane => ({ tabId, tabTitle: tabId, paneTitle: '', liveTitle: '', leafId: 'l', tabPanes: [], front, frontKnown: true, sure })
/** 앞 탭을 Orca 가 알려 주지 않아 앞으로 둔 창 */
const unknownPane = (tabId: string): Pane => ({ ...pane(tabId, true), frontKnown: false })
const layoutOf = (panes: Record<string, Pane>): Layout => new Map(Object.entries(panes))
const screen = (over: Partial<Screen>): Screen => ({ here: new Set(), tabs: 0, terminals: 0, layout: null, layoutFrom: 0, terminalShown: false, ...over })

// ── 지금 화면 (screenOf) ────────────────────────────────────────────────
test('화면: 보고 있는 워크스페이스를 모르면 here 가 null 이고, 알면 그 워크스페이스의 행(채팅 포함)만 든다', () => {
  const rows = [row('t1'), chat('c1'), row('t3', { workspaceId: 'w2' })]
  assert.equal(screenOf(rows, null, null, 0).here, null)
  const s = screenOf(rows, { workspaceId: 'w1', terminals: [{ id: 't1' }] }, null, 0)
  assert.deepEqual([...(s.here ?? [])].sort(), ['c1', 't1'])
})

test('화면: 터미널 탭 수는 배치의 탭으로 세고(창을 나눈 탭은 하나), 배치에 없는 터미널은 하나씩 센다', () => {
  const rows = [row('t1')]
  const focus = { workspaceId: 'w1', terminals: [{ id: 't1' }, { id: 't2' }] }
  assert.equal(screenOf(rows, focus, null, 0).tabs, 2) // 배치를 모르면 터미널마다 하나
  assert.equal(screenOf(rows, focus, layoutOf({ t1: pane('tab1', true), t2: pane('tab1', true) }), 0).tabs, 1) // 창을 나눈 한 탭
  assert.equal(screenOf(rows, focus, layoutOf({ t1: pane('tab1', true), t2: pane('tab2', false) }), 0).tabs, 2)
  assert.equal(screenOf(rows, focus, layoutOf({ t1: pane('tab1', true) }), 0).tabs, 2) // t2 는 배치에 없다
  assert.equal(screenOf([chat('c1')], { workspaceId: 'w1', terminals: [] }, null, 0).tabs, 0) // 채팅만 있는 워크스페이스
  // 행이 없는 셸 탭도 센다 (context 의 터미널), 행만 있고 context 에 없는 터미널도 센다
  assert.equal(screenOf([row('t1'), row('t9')], { workspaceId: 'w1', terminals: [{ id: 't1' }] }, null, 0).tabs, 2)
})

test('화면: 그 워크스페이스에서 터미널 탭이 앞인 것이 확실한지(Pane.sure)와 배치 정보를 읽기 시작한 시각을 담는다', () => {
  const focus = { workspaceId: 'w1', terminals: [{ id: 't1' }, { id: 't2' }] }
  const sure = layoutOf({ t1: pane('tab1', false, true), t2: pane('tab2', true, true) })
  assert.deepEqual([screenOf([row('t1')], focus, sure, 7000).terminalShown, screenOf([row('t1')], focus, sure, 7000).layoutFrom], [true, 7000])
  assert.equal(screenOf([row('t1')], focus, layoutOf({ t1: pane('tab1', true), t2: pane('tab2', false) }), 7000).terminalShown, false)
  // 다른 워크스페이스의 탭이 확실해도 보고 있는 곳이 아니면 세지 않는다
  assert.equal(screenOf([row('t1')], { workspaceId: 'w1', terminals: [{ id: 't1' }] }, layoutOf({ t1: pane('tab1', true), t8: pane('tab8', true, true) }), 0).terminalShown, false)
})

test('화면: 워크스페이스도 터미널도 없는 context 는 어디를 보고 있는지 알 수 없는 것이다 (here 가 null. 아무 데도 아닌 곳으로 옮긴 것으로 치지 않는다)', () => {
  const rows = [row('t1'), chat('c1')]
  assert.equal(screenOf(rows, { terminals: [] }, null, 0).here, null)
  assert.equal(screenOf(rows, { workspaceId: '', terminals: [] }, null, 0).here, null)
  // 둘 가운데 하나만 있어도 어디인지 안다: 터미널만 있는 context, 터미널이 없는(채팅·파일만 있는) 워크스페이스
  assert.deepEqual([...(screenOf(rows, { terminals: [{ id: 't1' }] }, null, 0).here ?? [])].sort(), ['c1', 't1'])
  assert.deepEqual([...(screenOf(rows, { workspaceId: 'w2', terminals: [] }, null, 0).here ?? ['?'])], [])
})

test('화면: 이 화면을 알기 전에 읽기 시작한 배치는 없는 것으로 둔다 (탭 수도, 앞 탭도, 터미널 탭이 앞인지도 그 배치로 정하지 않는다)', () => {
  const rows = [row('t3'), row('t9')]
  const focus = { workspaceId: 'w1', terminals: [{ id: 't3' }, { id: 't9' }] }
  // 옮겨 오기 전(300 에 읽기 시작)의 배치: t3 과 t9 가 한 탭을 나눠 쓰고 있었다. 이 화면에는 400 에 왔다 (그 사이 두 탭으로 갈라졌을 수 있다)
  const split = layoutOf({ t3: pane('tab3', true, true), t9: pane('tab3', true, true) })
  const old = screenOf(rows, focus, split, 300, 400)
  assert.deepEqual([old.layout, old.tabs, old.terminalShown], [null, 2, false]) // 배치를 모를 때와 같다: 터미널마다 한 탭으로 센다
  // 옮겨 온 뒤에(같은 시각 포함) 읽기 시작한 배치는 그대로 쓴다
  for (const from of [400, 450]) {
    const s = screenOf(rows, focus, split, from, 400)
    assert.deepEqual([s.layout, s.tabs, s.terminalShown], [split, 1, true])
  }
  // 화면을 알게 된 시각을 주지 않으면(눈 표시) 가진 배치를 그대로 쓴다
  assert.equal(screenOf(rows, focus, split, 300).tabs, 1)
})

// ── 한 줄이 지금 떠 있는가 (lookAt) ─────────────────────────────────────
test('떠 있는지: 보고 있는 워크스페이스를 모르면 알 수 없음, 다른 워크스페이스의 줄은 떠 있지 않다 (지금 기준으로 정확)', () => {
  assert.deepEqual(lookAt(row('t1'), screen({ here: null }), 500), { shown: null, asOf: 500 })
  assert.deepEqual(lookAt(row('t1'), screen({ here: new Set(['t9']), tabs: 3 }), 500), { shown: false, asOf: 500 })
})

test('떠 있는지: 터미널 탭이 하나 이하면 그 워크스페이스의 터미널과 채팅이 모두 떠 있다 (배치 정보가 없어도 정확)', () => {
  const s = screen({ here: new Set(['t1', 'c1']), tabs: 1 })
  assert.deepEqual(lookAt(row('t1'), s, 500), { shown: true, asOf: 500 })
  assert.deepEqual(lookAt(chat('c1'), s, 500), { shown: true, asOf: 500 }) // 채팅이 앞인지 터미널이 앞인지 알 수 없으면 둘 다 떠 있는 것으로 본다
  assert.deepEqual(lookAt(chat('c1'), screen({ here: new Set(['c1']), tabs: 0 }), 500), { shown: true, asOf: 500 })
  // 탭이 하나로 줄었는데 가진 배치가 그 탭을 뒤라고 하면(옆 탭을 닫기 전에 읽은 것), 그 '뒤'는 배치를 읽은 때의 판단이다
  const stale = screen({ here: new Set(['t1']), tabs: 1, layout: layoutOf({ t1: pane('tab1', false) }), layoutFrom: 300 })
  assert.deepEqual(lookAt(row('t1'), stale, 500), { shown: false, asOf: 300 })
  assert.deepEqual(lookAt(row('t1'), screen({ here: new Set(['t1']), tabs: 1, layout: layoutOf({ t1: pane('tab1', true) }), layoutFrom: 300 }), 500), { shown: true, asOf: 500 })
})

test('떠 있는지: 터미널 탭이 둘 이상이면 배치 정보의 앞 탭만 떠 있고, 그 판단은 배치를 읽기 시작한 시각의 것이다', () => {
  const s = screen({ here: new Set(['t1', 't2', 't7']), tabs: 2, layout: layoutOf({ t1: pane('tab1', true), t2: pane('tab2', false) }), layoutFrom: 300 })
  assert.deepEqual(lookAt(row('t1'), s, 500), { shown: true, asOf: 300 })
  assert.deepEqual(lookAt(row('t2'), s, 500), { shown: false, asOf: 300 })
  assert.deepEqual(lookAt(row('t7'), s, 500), { shown: null, asOf: 500 }) // 배치에 없는 터미널
  // 배치 정보를 못 읽으면(orca 명령 없음·실패) 알 수 없다
  assert.deepEqual(lookAt(row('t1'), screen({ here: new Set(['t1']), tabs: 2 }), 500), { shown: null, asOf: 500 })
  assert.deepEqual(lookAt(chat('c1'), screen({ here: new Set(['c1']), tabs: 2 }), 500), { shown: null, asOf: 500 })
})

test('떠 있는지: 배치가 앞 탭을 모르면(모두 앞으로 둔 것) 터미널 탭이 둘 이상인 곳의 터미널은 알 수 없다', () => {
  const s = screen({ here: new Set(['t1', 't2']), tabs: 2, layout: layoutOf({ t1: unknownPane('tab1'), t2: unknownPane('tab2') }), layoutFrom: 300 })
  assert.deepEqual(lookAt(row('t1'), s, 500), { shown: null, asOf: 500 })
  assert.deepEqual(lookAt(row('t2'), s, 500), { shown: null, asOf: 500 })
  // 터미널 탭이 하나뿐이면 앞 탭을 몰라도 그 탭이 떠 있다
  assert.deepEqual(lookAt(row('t1'), screen({ here: new Set(['t1']), tabs: 1, layout: layoutOf({ t1: unknownPane('tab1') }), layoutFrom: 300 }), 500), { shown: true, asOf: 500 })
})

test('떠 있는지: 이 화면으로 옮겨 오기 전에 읽기 시작한 배치로는 판단하지 않는다 (터미널이 둘 이상이면 새로 읽을 때까지 알 수 없다)', () => {
  const rows = [row('t1'), row('t2'), chat('c1')]
  const focus = { workspaceId: 'w1', terminals: [{ id: 't1' }, { id: 't2' }] }
  const l = layoutOf({ t1: pane('tab1', true), t2: pane('tab2', false) })
  // 300 에 읽기 시작한 배치를 갖고 있는데, 이 화면에는 400 에 왔다
  const s = screenOf(rows, focus, l, 300, 400)
  assert.deepEqual(lookAt(row('t1'), s, 500), { shown: null, asOf: 500 })
  assert.deepEqual(lookAt(row('t2'), s, 500), { shown: null, asOf: 500 }) // 옛 배치의 '뒤'도 믿지 않는다
  assert.deepEqual(lookAt(chat('c1'), s, 500), { shown: null, asOf: 500 })
  // 옮겨 온 뒤에 읽기 시작한 배치는 믿는다
  const fresh = screenOf(rows, focus, l, 450, 400)
  assert.deepEqual(lookAt(row('t1'), fresh, 500), { shown: true, asOf: 450 })
  assert.deepEqual(lookAt(row('t2'), fresh, 500), { shown: false, asOf: 450 })
  assert.deepEqual(lookAt(chat('c1'), fresh, 500), { shown: true, asOf: 450 })
  // 옛 배치가 두 터미널이 한 탭을 나눠 쓴다고 해도 마찬가지다 (그 사이 두 탭으로 갈라졌을 수 있다)
  const split = screenOf(rows, focus, layoutOf({ t1: pane('tab1', true), t2: pane('tab1', true) }), 300, 400)
  assert.deepEqual(lookAt(row('t1'), split, 500), { shown: null, asOf: 500 })
  // 터미널이 하나 이하면 배치가 필요 없다 → 옮기자마자 안다 (옛 배치가 그 탭을 뒤라고 했어도)
  const one = screenOf([row('t1'), chat('c1')], { workspaceId: 'w1', terminals: [{ id: 't1' }] }, layoutOf({ t1: pane('tab1', false) }), 300, 400)
  assert.deepEqual(lookAt(row('t1'), one, 500), { shown: true, asOf: 500 })
  // 다른 워크스페이스의 줄이 떠 있지 않다는 것도 배치와 상관없이 안다
  assert.deepEqual(lookAt(row('t9', { workspaceId: 'w9' }), s, 500), { shown: false, asOf: 500 })
})

test('순서: 옮기기 전 배치에서 한 탭을 나눠 쓰던 두 터미널이 그 사이 두 탭으로 갈라졌으면, 옮긴 뒤의 배치를 받기 전에는 도착으로 치지 않는다 (옛 배치로는 탭 수도 세지 않는다)', () => {
  const rows = [row('t3', { workspaceId: 'w3' }), row('t9', { workspaceId: 'w3', state: 'working' })]
  const w3 = { workspaceId: 'w3', terminals: [{ id: 't3' }, { id: 't9' }] }
  const split = layoutOf({ t3: pane('tab3', true), t9: pane('tab3', true) }) // 옮기기 전: 한 탭의 두 창
  const apart = layoutOf({ t3: pane('tab3', false), t9: pane('tab9', true) }) // 실제: 두 탭이고 tab9 가 앞이다
  let viewing: ReadonlyMap<string, Watch> = new Map()
  const at = (now: number, focus: { workspaceId: string; terminals: { id: string }[] }, layout: Layout, layoutFrom: number, since: number) => {
    const s = screenOf(rows, focus, layout, layoutFrom, since)
    const res = viewStep(viewing, rows, (r) => lookAt(r, s, now), now, DWELL)
    viewing = res.next
    return [res.seen, res.next.get('t3')?.phase ?? null, res.wakeAt]
  }
  assert.deepEqual(at(100, { workspaceId: 'w1', terminals: [] }, split, 0, 50), [[], 'away', null])
  // 1000 에 w3 으로 옮겼다. 가진 배치는 옮기기 전의 것 → 탭이 하나라고 믿지 않는다 (도착으로 치지 않는다)
  assert.deepEqual(at(1000, w3, split, 0, 1000), [[], 'away', null])
  // 머문 시간이 지나도 그대로다 (옮긴 뒤의 배치가 아직 오지 않았다)
  assert.deepEqual(at(1000 + DWELL + 100, w3, split, 0, 1000), [[], 'away', null])
  // 옮긴 뒤에 읽은 배치가 왔다: t3 은 뒤 탭이다 → 한 번도 본 적이 없다
  assert.deepEqual(at(3000, w3, apart, 1020, 1000), [[], 'away', null])
})

test('떠 있는지: 한 탭을 나눠 쓰는 터미널이 둘 이상이면 배치를 읽은 시각의 판단이다 (그 뒤 창 하나를 새 탭으로 떼었을 수 있다). 터미널이 하나면 지금 기준이다', () => {
  const rows = [row('t3'), row('t9'), chat('c1')]
  const split = layoutOf({ t3: pane('tab3', true), t9: pane('tab3', true) })
  const s = screenOf(rows, { workspaceId: 'w1', terminals: [{ id: 't3' }, { id: 't9' }] }, split, 300)
  assert.deepEqual([s.tabs, s.terminals], [1, 2]) // context 와 행에 함께 있는 터미널은 한 번만 센다
  for (const r of rows) assert.deepEqual(lookAt(r, s, 500), { shown: true, asOf: 300 }, r.key)
  // 시계가 뒤로 갔으면 그 배치는 가장 낡은 정보다
  assert.deepEqual(lookAt(row('t3'), s, 200), { shown: true, asOf: 0 })
  const one = screenOf([row('t3')], { workspaceId: 'w1', terminals: [{ id: 't3' }] }, layoutOf({ t3: pane('tab3', true) }), 300)
  assert.deepEqual([one.tabs, one.terminals], [1, 1])
  assert.deepEqual(lookAt(row('t3'), one, 500), { shown: true, asOf: 500 })
})

test('순서: 한 탭을 나눠 쓰던 창을 새 탭으로 뗀 뒤 뒤 탭에서 끝난 완료는, 떼기 전 배치로 본 것으로 치지 않는다. 여전히 한 탭이면 새 배치로 확인하고 떠날 때 내린다', () => {
  const rows = [row('t3', { workspaceId: 'w3' }), row('t9', { workspaceId: 'w3', state: 'working' })]
  const w3 = { workspaceId: 'w3', terminals: [{ id: 't3' }, { id: 't9' }] }
  const split = layoutOf({ t3: pane('tab3', true), t9: pane('tab3', true) })
  const apart = layoutOf({ t3: pane('tab3', false), t9: pane('tab9', true) })
  const run = () => {
    let viewing: ReadonlyMap<string, Watch> = new Map()
    return (now: number, focus: { workspaceId: string; terminals: { id: string }[] }, layout: Layout, layoutFrom: number) => {
      const s = screenOf(rows, focus, layout, layoutFrom)
      const res = viewStep(viewing, rows, (r) => lookAt(r, s, now), now, DWELL)
      viewing = res.next
      return [res.seen, res.next.get('t3')?.phase ?? null, res.stale]
    }
  }
  const w1 = { workspaceId: 'w1', terminals: [] }
  // 배치는 500 에 읽었고 t3 은 1000 에 끝났다 → 새로 읽기를 청한다
  const gone = run()
  assert.deepEqual(gone(1000, w3, split, 500), [[], 'new', true])
  assert.deepEqual(gone(1100, w3, apart, 1010), [[], 'away', false]) // 새 배치: 뒤 탭이다
  assert.deepEqual(gone(1100 + DWELL + 50, w1, apart, 1010), [[], 'away', false]) // 떠나도 그대로다
  const kept = run()
  assert.deepEqual(kept(1000, w3, split, 500), [[], 'new', true])
  assert.deepEqual(kept(1100, w3, split, 1010), [[], 'held', false])
  assert.deepEqual(kept(1100 + DWELL, w3, split, 1010), [[], 'held', true]) // 다 찼다 → 여전히 앞인지 다시 읽는다
  assert.deepEqual(kept(1200 + DWELL, w3, split, 1110 + DWELL), [[], 'watched', false])
  assert.deepEqual(kept(1300 + DWELL, w1, split, 1110 + DWELL), [['t3'], null, false])
})

test('순서: 화면을 옮긴 뒤 첫 배치 읽기가 늦으면, 옮기기 전 배치로 머문 시간을 시작하지 않고 옮긴 뒤 첫 새 관측부터 센다', () => {
  const rows = [row('t3', { workspaceId: 'w3' }), row('t9', { workspaceId: 'w3', state: 'working' })]
  const w3 = { workspaceId: 'w3', terminals: [{ id: 't3' }, { id: 't9' }] }
  const front3 = layoutOf({ t3: pane('tab3', true), t9: pane('tab9', false) })
  let viewing: ReadonlyMap<string, Watch> = new Map()
  const at = (now: number, focus: { workspaceId: string; terminals: { id: string }[] }, layoutFrom: number, since: number) => {
    const s = screenOf(rows, focus, front3, layoutFrom, since)
    const res = viewStep(viewing, rows, (r) => lookAt(r, s, now), now, DWELL)
    viewing = res.next
    return [res.seen, res.next.get('t3')?.phase ?? null, res.wakeAt]
  }
  // 다른 워크스페이스에 있을 때(0 에 읽기 시작) 읽은 배치는 w3 의 tab3 이 앞이라고 한다. 실제로는 그 뒤 tab9 가 앞이 됐다
  assert.deepEqual(at(100, { workspaceId: 'w1', terminals: [] }, 0, 50), [[], 'away', null])
  // 1000 에 w3 으로 옮겼다. 가진 배치는 옮기기 전의 것 → 도착으로 치지 않는다 (머문 시간을 시작하지 않는다)
  assert.deepEqual(at(1000, w3, 0, 1000), [[], 'away', null])
  // 옮긴 뒤의 첫 읽기(1020 에 시작)는 늦어서 2900 에 끝났고, 그 직전에 누른 tab3 이 앞이라고 한다 → 이때부터 센다
  assert.deepEqual(at(2900, w3, 1020, 1000), [[], 'arrived', 2900 + DWELL])
  // 바로 이어 읽은 배치(2900 에 시작)가 여전히 앞이라고 해도, 잠깐 본 것으로는 내리지 않는다
  assert.deepEqual(at(2950, w3, 2900, 1000), [[], 'arrived', 2900 + DWELL])
  // 머문 시간이 찬 뒤에 읽기 시작한 배치가 앞이라고 하면 내린다
  assert.deepEqual(at(2900 + DWELL + 50, w3, 2900 + DWELL, 1000), [['t3'], null, null])
})

test('떠 있는지: 시계가 뒤로 가서 배치를 읽은 시각이 지금보다 뒤이면, 그 배치는 가장 낡은 정보로 친다 (새로 읽기 전에는 믿지 않는다)', () => {
  const s = screen({ here: new Set(['t1', 't2']), tabs: 2, layout: layoutOf({ t1: pane('tab1', true), t2: pane('tab2', false) }), layoutFrom: 599_000 })
  assert.deepEqual(lookAt(row('t1'), s, 5000), { shown: true, asOf: 0 })
  assert.deepEqual(lookAt(row('t2'), s, 5000), { shown: false, asOf: 0 })
  // 지금과 같은 시각에 읽은 것은 그대로 믿는다
  assert.deepEqual(lookAt(row('t1'), { ...s, layoutFrom: 5000 }, 5000), { shown: true, asOf: 5000 })
})

test('순서: 시계가 뒤로 간 뒤에 도착한 곳은 옛 배치만으로 내리지 않는다 (도착하자마자 내려가지 않고, 새로 읽기를 청한다)', () => {
  const rows = [row('t1'), row('t2', { state: 'working' })]
  const layout = layoutOf({ t1: pane('tab1', true), t2: pane('tab2', false) })
  const w1 = { workspaceId: 'w1', terminals: [{ id: 't1' }, { id: 't2' }] }
  let viewing: ReadonlyMap<string, Watch> = new Map()
  // 배치는 시각 599000 에 읽었고, 그 뒤 시계가 4000 으로 돌아갔다
  const at = (now: number, focus: typeof w1 | { workspaceId: string; terminals: { id: string }[] }) => {
    const s = screenOf(rows, focus, layout, 599_000)
    const res = viewStep(viewing, rows, (r) => lookAt(r, s, now), now, DWELL)
    viewing = res.next
    return res
  }
  assert.deepEqual(at(4000, { workspaceId: 'w9', terminals: [] }).seen, [])
  assert.deepEqual(at(5000, w1).seen, []) // 도착: 옛 배치의 시각(599000)을 머문 시간으로 치지 않는다
  const later = at(5000 + DWELL, w1)
  assert.deepEqual([later.seen, later.stale], [[], true]) // 머문 시간이 찼지만 확인할 새 정보가 없다 → 새로 읽기를 청한다
})

test('떠 있는지: 채팅은 터미널 탭이 앞인 것이 확실할 때만 뒤에 있고, 아니면 떠 있는 것으로 본다 (눈 표시와 같은 기준)', () => {
  const l = layoutOf({ t1: pane('tab1', false, true), t2: pane('tab2', true, true) })
  const here = new Set(['c1', 't1', 't2'])
  assert.deepEqual(lookAt(chat('c1'), screen({ here, tabs: 2, layout: l, layoutFrom: 300, terminalShown: true }), 500), { shown: false, asOf: 300 })
  assert.deepEqual(lookAt(chat('c1'), screen({ here, tabs: 2, layout: l, layoutFrom: 300, terminalShown: false }), 500), { shown: true, asOf: 300 })
})

// ── 확인함으로 내릴 때 (viewStep) ───────────────────────────────────────
type Step = [now: number, shown: boolean | null, asOf?: number]
/** 한 줄만 두고 차례로 판단한다. 그때마다 [확인함으로 옮겼는지, 그 줄의 단계, 다시 볼 시각, 새 배치 정보가 필요한지] */
function run(steps: Step[], r = row('t1')) {
  let state: ReadonlyMap<string, Watch> = new Map()
  return steps.map(([now, shown, asOf]) => {
    const res = viewStep(state, [r], (): Look => ({ shown, asOf: asOf ?? now }), now, DWELL)
    state = res.next
    return [res.seen.includes(r.key), res.next.get(r.key)?.phase ?? null, res.wakeAt, res.stale]
  })
}

test('확인: 다른 곳에 있던 완료에 가서 1.5초 머물면 확인함으로 내린다 (그 전에는 그대로)', () => {
  assert.deepEqual(run([[0, false], [10_000, true], [11_000, true], [11_500, true]]), [
    [false, 'away', null, false],
    [false, 'arrived', 11_500, false], // 머문 시간이 찰 때 다시 본다
    [false, 'arrived', 11_500, false],
    [true, null, null, false]
  ])
})

test('확인: 지나가기만 한 완료는 그대로 두고, 다시 와서 머물면 내린다', () => {
  assert.deepEqual(run([[0, false], [10_000, true], [10_800, false], [20_000, true], [21_600, true]]).map((x) => [x[0], x[1]]), [
    [false, 'away'], [false, 'arrived'], [false, 'away'], [false, 'arrived'], [true, null]
  ])
})

test('확인: 보고 있는 화면에서 끝난 완료는 머물러도 그대로이고, 다른 곳으로 옮기는 순간 내린다', () => {
  assert.deepEqual(run([[0, true], [60_000, true], [60_001, false]]), [
    [false, 'held', 1500, false], // 머문 시간이 찰 때 여전히 앞인지 다시 본다
    [false, 'watched', null, false], // 자리를 비운 사이 끝난 것은 돌아와도 완료로 보인다
    [true, null, null, false]
  ])
})

test('확인: 보고 있던 완료는 머문 시간이 찬 뒤에 읽은 정보로 여전히 앞이라고 확인된 것만, 떠날 때 내린다', () => {
  // 1000 에 끝났고, 1100 에 읽기 시작한 배치를 1300 에 받아 앞 탭인 것을 알았다 (받은 때부터 센다). 그 뒤로 탭을 바꿨는지는 다시 읽어야 안다
  const start: Step[] = [[1000, true, 400], [1300, true, 1100], [2800, true, 1100]]
  assert.deepEqual(run(start), [
    [false, 'new', null, true],
    [false, 'held', 2800, false],
    [false, 'held', null, true] // 머문 시간은 찼지만 정보가 1100 의 것 → 새로 읽는다
  ])
  // 새로 읽어도 앞 탭이면 본 것이다 → 떠날 때 내린다
  assert.deepEqual(run([...start, [3100, true, 2800], [9000, false]]).slice(3).map((x) => [x[0], x[1]]), [[false, 'watched'], [true, null]])
  // 머문 시간이 차기 전에 읽기 시작한 배치로는 채우지 않는다 (받은 때부터 1.5초 뒤에 읽기 시작한 것이어야 한다)
  assert.deepEqual(run([...start, [3100, true, 2700], [9000, false]]).slice(3).map((x) => [x[0], x[1]]), [[false, 'held'], [false, 'away']])
  // 새로 읽으니 뒤 탭이었다 (끝나고 곧 탭을 바꿨다) → 완료로 남는다
  assert.deepEqual(run([...start, [3100, false, 2800], [9000, false]]).slice(3).map((x) => [x[0], x[1]]), [[false, 'away'], [false, 'away']])
  // 다시 확인하기 전에 워크스페이스를 떠나도(정확한 정보) 내리지 않는다: 떠나기 직전까지 앞이었는지 모른다
  assert.deepEqual(run([[1000, true, 400], [1300, true, 1100], [11_000, false]]).map((x) => [x[0], x[1]]).at(-1), [false, 'away'])
})

test('확인: 끝나자마자(1.5초 안에) 옮기면 본 것으로 치지 않고, 다시 와서 머물면 내린다', () => {
  assert.deepEqual(run([[0, true], [1000, false], [5000, true], [6500, true]]).map((x) => [x[0], x[1]]), [
    [false, 'held'], [false, 'away'], [false, 'arrived'], [true, null]
  ])
})

test('확인: 떠 있는지 알 수 없는 동안에는 아무것도 바꾸지 않는다', () => {
  // 처음부터 모르면 판단을 미루고, 처음 알게 된 때 떠 있으면 보고 있던 것으로 둔다 (내리지 않는다)
  assert.deepEqual(run([[0, null], [5000, null], [6000, true]]).map((x) => [x[0], x[1], x[3]]), [[false, 'new', false], [false, 'new', false], [false, 'held', false]])
  // 머문 시간이 찬 것이 확인된 완료는 모르는 동안에도 그대로 두고, 떠난 것이 확인되면 내린다
  assert.deepEqual(run([[0, true], [1500, true], [5000, null], [6000, false]]).map((x) => [x[0], x[1]]), [[false, 'held'], [false, 'watched'], [false, 'watched'], [true, null]])
})

test('확인: 떠 있는지 모르던 시간은 머문 시간으로 치지 않는다', () => {
  // 처음부터 모르다가 알게 된 줄: 알게 된 때부터 센다 (알게 된 직후 떠나면 그대로)
  assert.deepEqual(run([[0, null], [60_000, true], [60_100, false]]).map((x) => [x[0], x[1]]), [[false, 'new'], [false, 'held'], [false, 'away']])
  // 가서 머무는 중에 모르게 되면 처음부터 다시 센다: 다시 알게 된 순간 바로 내리지 않고, 그때부터 머물러야 내린다
  assert.deepEqual(run([[0, false], [1000, true], [1200, null], [30_000, true], [31_000, true], [31_500, true]]).map((x) => [x[0], x[1]]), [
    [false, 'away'], [false, 'arrived'], [false, 'away'], [false, 'arrived'], [false, 'arrived'], [true, null]
  ])
  // 보고 있던 완료도 머문 시간이 차기 전에 모르게 되면, 다시 알게 된 때부터 센다
  assert.deepEqual(run([[0, true], [500, null], [5000, true], [5100, false]]).map((x) => [x[0], x[1]]), [[false, 'held'], [false, 'new'], [false, 'held'], [false, 'away']])
  // 낡은 정보로 판단을 미뤘던 줄은, 떠 있는 것을 확인해 준 정보를 받은 때부터 센다 (그 정보를 읽기 시작한 시각 1100 으로 거슬러 올라가지 않는다)
  let state: ReadonlyMap<string, Watch> = new Map()
  for (const [now, asOf] of [[1000, 400], [1300, 1100]]) state = viewStep(state, [row('t1')], () => ({ shown: true, asOf }), now, DWELL).next
  assert.deepEqual(state.get('t1'), { since: 1000, at: 1300, phase: 'held' })
})

test('확인: 보고 있던 완료의 머문 시간도 떠 있다는 정보를 받은 때부터 센다 (읽기 시작한 시각으로 거슬러 올라가지 않는다: 읽는 사이 컴퓨터가 잠들었을 수 있다)', () => {
  // 1000 에 읽기 시작한 배치가 61000 에야 왔다 (그 사이 60초는 잠들어 있었다). 곧이어 읽은 배치도 앞이라고 하고, 0.1초 뒤에 떠났다
  assert.deepEqual(run([[1000, null], [61_000, true, 1000], [61_050, true, 61_020], [61_100, false]]).map((x) => [x[0], x[1], x[2]]), [
    [false, 'new', null],
    [false, 'held', 61_000 + DWELL], // 받은 때부터 센다
    [false, 'held', 61_000 + DWELL], // 읽기 시작한 때(1000)부터 세면 여기서 머문 시간이 찬 것이 된다
    [false, 'away', null] // 0.1초 보고 떠났다 → 완료로 남는다
  ])
})

test('확인: 시계가 뒤로 가도 새 정보를 끝없이 청하지 않는다 (기록의 시각이 지금보다 뒤면 지금으로 낮춘다)', () => {
  const future = new Map<string, Watch>([['t1', { since: 1000, at: 600_000, phase: 'watched' }]])
  const res = viewStep(future, [row('t1')], () => ({ shown: false, asOf: 5000 }), 5000, DWELL)
  assert.deepEqual([res.seen, res.stale], [['t1'], false])
  const held = viewStep(new Map<string, Watch>([['t1', { since: 1000, at: 600_000, phase: 'held' }]]), [row('t1')], () => ({ shown: true, asOf: 5000 }), 5000, DWELL)
  assert.deepEqual([held.next.get('t1'), held.stale, held.wakeAt], [{ since: 1000, at: 5000, phase: 'held' }, false, 6500])
})

test('확인: 끝난 것을 안 때보다 먼저 읽은 배치 정보로는 판단하지 않고 새 정보를 청한다. 새 정보가 뒤 탭이라고 하면 완료로 남는다', () => {
  // 1000 에 끝난 것을 알았는데 배치 정보는 400 에 읽은 것 (그 사이 탭을 바꿨을 수 있다)
  assert.deepEqual(run([[1000, true, 400], [1300, true, 1100]]), [
    [false, 'new', null, true],
    [false, 'held', 2800, false] // 받은 때(1300)부터 센다
  ])
  // 새로 읽으니 뒤 탭이었다 → 본 적이 없다. 그 뒤에 계속 뒤에 있어도 내리지 않는다
  assert.deepEqual(run([[1000, true, 400], [1300, false, 1100], [9000, false, 8000]]).map((x) => [x[0], x[1], x[3]]), [
    [false, 'new', true], [false, 'away', false], [false, 'away', false]
  ])
  // 옛 정보가 뒤 탭이라고 해도 마찬가지로 새 정보를 청한다 (방금 그 탭으로 옮겨 보고 있었을 수 있다)
  assert.deepEqual(run([[1000, false, 400], [1300, true, 1100]]).map((x) => [x[0], x[1], x[3]]), [[false, 'new', true], [false, 'held', false]])
})

test('확인: 가서 머문 시간은 그 뒤에 읽은 배치 정보로만 채운다 (머문 시간이 찬 뒤에 읽은 정보가 여전히 앞 탭이라고 해야 내린다)', () => {
  // 10000 에 워크스페이스를 바꿨고, 그때 가진 배치 정보(4000 에 읽음)는 앞 탭이라고 한다
  assert.deepEqual(run([[0, false], [10_000, true, 4000], [11_500, true, 10_300], [11_900, true, 11_500]]), [
    [false, 'away', null, false],
    [false, 'arrived', 11_500, false],
    [false, 'arrived', null, true], // 머문 시간은 찼지만 정보가 10300 의 것 → 새로 읽는다
    [true, null, null, false]
  ])
  // 새로 읽으니 뒤 탭이었으면 내리지 않는다
  assert.deepEqual(run([[0, false], [10_000, true, 4000], [11_500, true, 10_300], [11_900, false, 11_500]]).map((x) => [x[0], x[1]]).at(-1), [false, 'away'])
  // 도착하기 전에 읽기 시작한 정보가 뒤늦게 뒤 탭이라고 해도 믿지 않는다
  assert.deepEqual(run([[0, false], [10_000, true, 4000], [10_200, false, 9900], [11_500, false, 9900]]).map((x) => [x[0], x[1], x[3]]), [
    [false, 'away', false], [false, 'arrived', false], [false, 'arrived', false], [false, 'arrived', true]
  ])
})

test('확인: 보고 있던 완료가 뒤로 갔다는 정보는 그 완료를 안 뒤에 읽은 것일 때만 믿는다', () => {
  // 탭이 하나라 정확히 알던 것이, 탭이 늘어 배치 정보(옛것)로 보게 됐다: 옛 정보의 "뒤"는 믿지 않고 새로 읽는다
  assert.deepEqual(run([[5000, true], [6500, true], [9000, false, 3000], [9300, false, 9100]]).map((x) => [x[0], x[1], x[3]]), [
    [false, 'held', false], [false, 'watched', false], [false, 'watched', true], [true, null, false]
  ])
})

test('확인: 다시 일하다 끝난 줄(끝난 시각이 바뀜)은 처음부터 다시 보고, 이미 확인했거나 끝나지 않은 줄은 살피지 않는다', () => {
  const exact = (shown: boolean | null, now: number) => (): Look => ({ shown, asOf: now })
  const held = viewStep(new Map(), [row('t1')], exact(true, 0), 0, DWELL).next
  assert.equal(held.get('t1')?.phase, 'held')
  // 그 사이 다시 일하고 뒤 탭에서 끝났다 (since 가 다르다) → 앞의 '보고 있었다'로 내리지 않는다
  const again = viewStep(held, [row('t1', { since: 50_000 })], exact(false, 60_000), 60_000, DWELL)
  assert.deepEqual([again.seen, again.next.get('t1')], [[], { since: 50_000, at: 60_000, phase: 'away' }])
  // 작업 중·승인 대기·확인함·목록에서 빠진 줄은 기록을 버린다
  for (const r of [row('t1', { state: 'working' }), row('t1', { state: 'waiting' }), row('t1', { dismissed: true })]) {
    const res = viewStep(held, [r], exact(false, 60_000), 60_000, DWELL)
    assert.deepEqual([res.seen, res.next.size], [[], 0])
  }
  assert.equal(viewStep(held, [], exact(false, 60_000), 60_000, DWELL).next.size, 0)
})

test('확인: 멈춤(실패·중단으로 끝난 완료)도 같은 규칙을 따른다', () => {
  assert.deepEqual(run([[0, false], [10_000, true], [11_500, true]], row('t1', { stopped: true })).map((x) => x[0]), [false, false, true])
})

test('확인: 여러 줄을 함께 보면 내릴 줄은 목록 순서대로, 다시 볼 시각은 가장 이른 것', () => {
  const rows = [row('a'), row('b'), row('c'), row('d')]
  const first = viewStep(new Map(), rows, (r) => ({ shown: r.key === 'd', asOf: 0 }), 0, DWELL) // d 만 보고 있었다
  const arrive = (now: number, keys: string[]) => (r: Row): Look => ({ shown: keys.includes(r.key), asOf: now })
  const s1 = viewStep(first.next, rows, arrive(1000, ['a', 'd']), 1000, DWELL)
  const s2 = viewStep(s1.next, rows, arrive(1400, ['a', 'b', 'd']), 1400, DWELL)
  const s3 = viewStep(s2.next, rows, arrive(2000, ['a', 'b', 'd']), 2000, DWELL) // d 는 끝난 뒤로 1.5초 넘게 떠 있었다
  assert.deepEqual([s1.wakeAt, s2.wakeAt, s3.wakeAt, s3.seen], [1500, 1500, 2500, []])
  const s4 = viewStep(s3.next, rows, arrive(2900, ['a', 'b']), 2900, DWELL) // a 와 b 는 머물렀고, d 에서는 떠났다
  assert.deepEqual([s4.seen, s4.wakeAt, [...s4.next.keys()]], [['a', 'b', 'd'], null, ['c']])
})

test('순서: 어디인지 알 수 없는 context 가 끼어도, 보고 있던 완료를 떠난 것으로도 다시 도착한 것으로도 치지 않는다', () => {
  const rows = [row('t1')]
  const w1 = { workspaceId: 'w1', terminals: [{ id: 't1' }] }
  const unknown = { terminals: [] }
  const play = (steps: [number, { workspaceId?: string; terminals: { id: string }[] }][]) => {
    let viewing: ReadonlyMap<string, Watch> = new Map()
    return steps.map(([now, focus]) => {
      const s = screenOf(rows, focus, null, 0)
      const res = viewStep(viewing, rows, (r) => lookAt(r, s, now), now, DWELL)
      viewing = res.next
      return [res.seen.includes('t1'), res.next.get('t1')?.phase ?? null]
    })
  }
  // 보고 있는 화면에서 끝나 머문 시간이 찬 줄(watched): 알 수 없는 context 가 와도, 같은 화면의 context 가 다시 와도 그대로다. 정말 떠나면 내린다
  assert.deepEqual(play([[1000, w1], [3000, w1], [4000, unknown], [4100, w1], [9000, w1], [9500, { workspaceId: 'w9', terminals: [] }]]), [
    [false, 'held'], [false, 'watched'], [false, 'watched'], [false, 'watched'], [false, 'watched'], [true, null]
  ])
  // 머문 시간이 차기 전(held)에 끼어도 '가서 머문 것'(arrived)이 되지 않는다: 오래 머물러도 내리지 않고, 떠날 때 내린다
  assert.deepEqual(play([[1000, w1], [1200, unknown], [1300, w1], [9000, w1], [9500, { workspaceId: 'w9', terminals: [] }]]), [
    [false, 'held'], [false, 'new'], [false, 'held'], [false, 'watched'], [true, null]
  ])
})
