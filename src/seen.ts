// Orca 화면에서 직접 본 완료·멈춤을 '확인함'으로 내리는 판단 (순수 로직: Orca 도 시계도 부르지 않는다).
//
// 패널의 칩을 눌러 열면 워커가 바로 확인함으로 옮긴다. 여기서는 패널을 거치지 않고 Orca 에서 그 세션을 본 경우를 가린다.
// 기준은 눈 표시와 같다: 보고 있는 워크스페이스의 줄이고, 다른 터미널 탭 뒤에 있지 않으면 '떠 있다'.
//   - 다른 곳에 있던 완료에 가서 머물면(dwell) 확인함으로 내린다. 지나가기만 하면 그대로 둔다.
//   - 보고 있는 화면에서 끝난 완료는 그대로 두고, 다른 탭·워크스페이스로 옮기는 순간 내린다
//     (자리를 비운 사이 끝난 것이 돌아왔을 때 완료로 보이게). 끝난 뒤 머문 시간이 차기 전에 옮기면 그대로 둔다.
//   - 떠 있는지 알 수 없으면 내리지 않고, 모르던 시간은 머문 시간으로 치지 않는다.
// 어느 탭이 앞인지는 orca 명령으로 가끔 읽는 배치 정보라 낡았을 수 있다 → 판단마다 그 정보를 읽기 시작한 시각(asOf)을 달고,
// 그 줄을 알게 된 때보다 먼저 읽은 정보로는 판단하지 않는다 (stale 로 새 정보를 청한다).
// 배치에서 읽는 사실(탭 수, 앞 탭, 한 탭을 나눠 쓰는 창)은 모두 이 화면으로 옮겨 온 뒤에 읽기 시작한 배치에서만 읽는다:
// 그 전의 배치는 옮기기 전의 화면이라 어떤 계산에도 쓰지 않는다 (없는 것으로 둔다 → 옮긴 뒤에 새로 읽을 때까지 알 수 없다).
// 머문 시간은 떠 있다는 것을 알게 된 때(그 정보를 받아 판단한 때)부터 센다. 정보를 읽기 시작한 시각으로 거슬러 올라가지 않는다
// (읽는 데 걸린 시간은 본 시간으로 치지 않는다). 다 찼는지는 그 뒤에 읽기 시작한 정보로 확인한다.
// 시각은 모두 워커가 주는 같은 시계의 값이다 (워커는 벽시계가 아니라 단조 시계를 쓴다: 시각을 맞춰도 머문 시간이 늘지 않게).
import { focusedKeys, type Focus, type Row } from './sessions'
import type { Layout } from './tabs'

/** 한 줄이 지금 화면 앞에 떠 있는가. shown null = 알 수 없다. asOf = 이 판단에 쓴 정보의 시각 (정확한 판단이면 지금) */
export type Look = { shown: boolean | null; asOf: number }

/** 지금 Orca 화면에 대해 아는 것 */
export type Screen = {
  /** 보고 있는 워크스페이스의 행 key 들. 보고 있는 워크스페이스를 모르면 null */
  here: ReadonlySet<string> | null
  /** 그 워크스페이스의 터미널 탭 수 (창을 나눈 탭은 하나, 배치에 없는 터미널은 하나씩) */
  tabs: number
  /** 그 워크스페이스의 서로 다른 터미널 수 (창을 나눈 탭은 창마다 하나) */
  terminals: number
  /** 터미널 id → 탭 자리. 못 읽었거나, 가진 것이 이 화면을 알기 전에 읽기 시작한 배치면 null */
  layout: Layout | null
  /** 그 배치 정보를 읽기 시작한 시각 */
  layoutFrom: number
  /** 그 워크스페이스에서 터미널 탭이 앞인 것이 확실한가 (Pane.sure → 채팅은 뒤에 있다) */
  terminalShown: boolean
}

/** 목록·보고 있는 워크스페이스·배치 정보로 지금 화면을 정리한다.
 *  since = 이 화면을 알게 된 시각 (보고 있는 곳이 바뀐 때). 그보다 먼저 읽기 시작한 배치는 옮겨 오기 전의 화면이다 → 없는 것으로 둔다:
 *  탭 수도, 앞 탭도, 터미널 탭이 앞인지도 그 배치로 정하지 않는다 (한 탭을 나눠 쓰던 창이 그 사이 다른 탭으로 갈라졌을 수 있다).
 *  눈 표시는 since 를 주지 않아 가진 배치를 그대로 쓴다.
 *  워크스페이스도 터미널도 없는 context 는 어디를 보고 있는지 알 수 없는 것이다 (아무 데도 아닌 곳으로 옮긴 것이 아니다) → here 는 null */
export function screenOf(rows: readonly Row[], focus: Focus, layout: Layout | null, layoutFrom: number, since = 0): Screen {
  if (layoutFrom < since) layout = null
  if (!focus || (!focus.workspaceId && !focus.terminals.length)) return { here: null, tabs: 0, terminals: 0, layout, layoutFrom, terminalShown: false }
  const here = focusedKeys(rows, focus)
  // 그 워크스페이스의 터미널: context 가 알려 준 것(행이 없는 셸 탭 포함)과 그 워크스페이스 행의 터미널
  const ids = [...new Set([...focus.terminals.map((t) => t.id), ...rows.flatMap((r) => (here.has(r.key) && r.terminalId ? [r.terminalId] : []))])]
  return {
    here,
    tabs: new Set(ids.map((id) => layout?.get(id)?.tabId || `?${id}`)).size,
    terminals: ids.length,
    layout,
    layoutFrom,
    terminalShown: ids.some((id) => layout?.get(id)?.sure === true)
  }
}

/** 그 줄이 지금 떠 있는가 (눈 표시와 같은 기준).
 *  터미널이 하나 이하면 앞/뒤가 바뀔 수 없어 지금 기준으로 정확하고, 둘 이상이면 배치 정보의 시각 기준이다.
 *  한 탭을 나눠 쓰는 창들도 그렇다: 탭이 하나라는 것 자체가 배치에서 읽은 사실이고, 그 뒤 창 하나를 새 탭으로 떼면 나머지는 뒤로 간다.
 *  배치가 그 탭을 뒤라고 하면, 탭이 하나로 줄어든 뒤여도(옆 탭을 닫기 전에 읽은 배치) 그 판단은 배치를 읽은 때의 것이다.
 *  채팅이 앞인지 첫 터미널 탭이 앞인지는 Orca 가 알려 주지 않는다 → 터미널 탭이 앞인 것이 확실하지 않으면 둘 다 떠 있는 것으로 본다.
 *  눈 표시와 다른 곳은 둘이다. 배치가 앞 탭을 몰라 모든 탭을 앞으로 둔 경우(Pane.frontKnown 거짓)와,
 *  가진 배치가 이 화면으로 옮겨 오기 전에 읽기 시작한 것인 경우(screenOf 가 없는 것으로 둔다): 눈은 붙지만 여기서는 터미널이 둘 이상이면 알 수 없다고 한다
 *  (옮기기 전의 배치로 머문 시간을 시작하지 않는다. 옮긴 뒤 처음 받은 배치부터 센다) */
export function lookAt(row: Row, screen: Screen, now: number): Look {
  if (!screen.here) return { shown: null, asOf: now }
  if (!screen.here.has(row.key)) return { shown: false, asOf: now }
  const pane = row.terminalId ? screen.layout?.get(row.terminalId) : undefined
  // 시계가 뒤로 가서 배치를 읽은 시각이 지금보다 뒤가 됐다 → 그 배치는 가장 낡은 정보다 (새로 읽기 전에는 믿지 않는다)
  const from = screen.layoutFrom > now ? 0 : screen.layoutFrom
  if (pane?.front === false) return { shown: false, asOf: from }
  if (screen.tabs <= 1) return { shown: true, asOf: screen.terminals > 1 ? from : now }
  // 배치가 없거나(옮겨 오기 전의 것뿐인 때 포함), 그 터미널이 배치에 없거나, 배치가 앞 탭을 몰라 앞으로 둔 것이면 알 수 없다
  if (!screen.layout || (row.terminalId && !pane?.frontKnown)) return { shown: null, asOf: now }
  return { shown: pane ? true : !(row.chat && screen.terminalShown), asOf: from }
}

/** 확인하지 않은 완료 한 줄을 지켜본 기록. at = 그 단계가 시작된 시각 (머문 시간을 여기서부터 센다).
 *  new = 아직 떠 있는지 확실히 모른다, away = 떠 있지 않았다, arrived = 다른 곳에 있다가 와서 떠 있다,
 *  held = 떠 있는 채로 끝났다(보고 있던 것), watched = held 인 채로 머문 시간이 찬 것이 확인됐다 (떠나면 내린다) */
export type Watch = { since: number; at: number; phase: 'new' | 'away' | 'arrived' | 'held' | 'watched' }

/**
 * 한 번 판단한다. rows = 목록에 보이는 행, look = 그 줄이 지금 떠 있는지, dwell = 머물러야 하는 시간.
 * seen = 확인함으로 내릴 줄, next = 다음 판단에 넘길 기록, wakeAt = 머문 시간이 차서 다시 봐야 하는 시각,
 * stale = 가진 배치 정보가 너무 오래돼 판단하지 못한 줄이 있다 (새로 읽고 다시 부른다).
 *
 * 머문 시간은 떠 있다는 것을 알게 된 이 판단의 때(now)부터 세고 (가서 머문 줄이든 보고 있던 줄이든, 그 정보를 읽기 시작한 시각으로 거슬러 올라가지 않는다),
 * "그 시간이 찬 뒤에 읽기 시작한 정보가 여전히 앞이라고 할 때" 찬 것으로 친다 (그 사이 탭을 바꿨을 수 있다).
 * 가서 머문 줄(arrived)은 그때 내리고, 보고 있던 줄(held)은 그때 watched 가 되어 떠나는 순간 내린다.
 * 떠 있는지 모르던 시간은 머문 시간으로 치지 않는다: 모르게 되면 arrived 는 away 로, held 는 new 로 돌아간다.
 */
export function viewStep(
  prev: ReadonlyMap<string, Watch>,
  rows: readonly Row[],
  look: (row: Row) => Look,
  now: number,
  dwell: number
): { next: Map<string, Watch>; seen: string[]; wakeAt: number | null; stale: boolean } {
  const next = new Map<string, Watch>()
  const seen: string[] = []
  let wakeAt: number | null = null
  let stale = false
  for (const row of rows) {
    if (row.state !== 'done' || row.dismissed) continue
    const old = prev.get(row.key)
    // 다시 일하다 끝난 줄(끝난 시각이 다르다)은 처음부터 다시 본다
    let w: Watch = old && old.since === row.since ? old : { since: row.since, at: now, phase: 'new' }
    // 시계가 뒤로 갔다 → 지금으로 낮춘다 (안 그러면 어떤 새 정보도 "이 줄을 알기 전의 것"이 되어 끝없이 다시 읽는다)
    if (w.at > now) w = { ...w, at: now }
    const l = look(row)
    // 이 단계가 시작된 뒤에 읽은 정보만 믿는다
    const fresh = l.shown !== null && l.asOf >= w.at
    if (w.phase === 'new') {
      // 떠 있는 것이 확인되면 지금부터 센다 (모르던 시간도, 그 정보를 읽는 데 걸린 시간도 치지 않는다)
      if (fresh) w = l.shown ? { ...w, at: now, phase: 'held' } : { ...w, phase: 'away' }
      else if (l.shown !== null) stale = true
    } else if (w.phase === 'away') {
      if (l.shown) w = { ...w, at: now, phase: 'arrived' }
    } else if (w.phase === 'watched' && l.shown === false) {
      if (!fresh) stale = true
      else {
        seen.push(row.key)
        continue
      }
    }
    if (w.phase === 'arrived' || w.phase === 'held') {
      if (l.shown === null) w = w.phase === 'arrived' ? { ...w, phase: 'away' } : { ...w, at: now, phase: 'new' }
      else if (fresh && !l.shown) w = { ...w, phase: 'away' }
      else if (l.shown && l.asOf - w.at >= dwell) {
        if (w.phase === 'arrived') {
          seen.push(row.key)
          continue
        }
        w = { ...w, phase: 'watched' }
      } else if (now - w.at < dwell) wakeAt = Math.min(wakeAt ?? Infinity, w.at + dwell)
      else stale = true // 머문 시간은 찼는데 가진 정보가 그 전의 것이다
    }
    next.set(row.key, w)
  }
  return { next, seen, wakeAt, stale }
}
