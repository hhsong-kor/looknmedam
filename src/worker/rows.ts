// 줄 하나의 상태를 바꾼다: 상태 반영(apply), 확인함으로 내리기(dismiss), 목록에서 지우기(forget)
import { notifyKind, type Row } from '../sessions'
import { isWaiting, type Core } from './core'
import type { List } from './list'
import type { Screens } from './screens'
import type { Store } from './store'
import type { Tabs } from './tabs'

export type Rows = ReturnType<typeof createRows>

export function createRows(core: Core, store: Store, { notify, publish }: List, tabs: Tabs, screens: Screens) {
  const { rows, paneAlias, sessionAlias, lastSession, sessionAt, sessionUnsure, touchedGen } = core
  const { hidden, unloaded, turned, judged, uncheckedStops, chatPanes, mark, saveDismissed, saveHidden } = store
  /** 이벤트가 알려 온 메인 에이전트의 판정 가운데 아직 어느 완료에도 쓰지 않은 것 (true = 실패·중단). 그 줄이 새로 완료가 될 때 쓰고 버린다:
   *  - 줄이 아직 완료가 아닐 때(서브에이전트가 돈다) 먼저 온 판정: 다 끝난 완료에는 판정이 다시 실리지 않을 수 있다
   *  - 이미 완료인 줄에 온 판정: 작업 중 이벤트를 놓친 새 완료의 것일 수 있다 (목록의 완료 시각이 앞으로 가면 그때 쓴다)
   *  메인 에이전트가 다시 일하거나 줄이 완료에서 벗어나면(새 턴) 버린다 */
  const mainVerdicts = new Map<string, boolean>()
  /** 목록이 마지막으로 알려 준 그 줄의 완료 시각 (stateStartedAt). 다음 목록의 완료 시각이 이보다 뒤면 그 사이 다시 일하고 새로 끝난 것이다
   *  (작업 중 이벤트를 받지 못했다). 줄이 완료가 아닌 상태로 보이면 지운다 */
  const listedDone = new Map<string, number>()
  /** 완료인 줄에 뒤늦게 온 실패 판정으로 이미 멈춤을 알린 줄. 그 판정이 작업 중 이벤트를 놓친 새 완료의 것이었으면, 목록이 그 완료를 새 완료로
   *  확인할 때(fresh) 같은 멈춤을 또 알리게 된다 → 그때 한 번 건너뛴다. 줄이 완료에서 벗어나면 지운다 */
  const toldStop = new Set<string>()

  /** 상태 하나를 반영하고, 사람이 봐야 하는 상태로 새로 바뀌었으면 알린다.
   *  fresh = 상태는 그대로 완료인데 그 사이 다시 일하고 새로 끝난 완료다 (목록의 완료 시각으로 안다) → 상태가 바뀐 것과 같이 다룬다 */
  const apply = (next: Row, fresh = false) => {
    const prev = rows.get(next.key)
    const changed = !prev || prev.state !== next.state || fresh
    if (next.state !== 'done') {
      listedDone.delete(next.key)
      toldStop.delete(next.key)
    }
    if (prev && changed && unloaded.size) turned.add(next.key)
    if (next.stopped !== undefined && unloaded.size) judged.add(next.key)
    // Orca 가 승인 대기가 아니라고 하거나 새로 승인 대기가 됐으면, 화면으로 한 추정은 버리고 처음부터 다시 본다
    // (작업 중으로 바꿔 둔 줄에 다시 온 승인 대기 이벤트는 여기까지 오지 않는다: 이벤트 처리에서 화면부터 다시 본다)
    if (!isWaiting(next.state) || changed) screens.forgetWait(next.key)
    if (!prev && next.terminalId) tabs.newTerminal(next.terminalId)
    // 완료 확인 표시는 완료 상태로 남아 있는 동안만 유지. 처음 보는 세션은 저장해 둔 표시를 따른다
    let isDismissed = false
    if (next.state === 'done') isDismissed = prev ? !changed && prev.dismissed : store.dismissed.has(next.key)
    // 멈춤(실패·중단으로 끝남)은 판정이 실린 이벤트만 알려 준다 (next.stopped 가 true·false).
    // 판정 없이 온 줄(목록, 옛 Orca 의 이벤트)은 같은 완료에 머무는 동안 앞의 판정을 잇고, 처음 보는 완료 줄은 저장해 둔 표시를 따른다
    let isStopped = false
    // 완료로 바뀌는 줄에 판정이 없으면, 서브에이전트가 도는 동안 먼저 받아 둔 메인 에이전트의 판정을 쓴다 (mainVerdicts)
    if (next.state === 'done') {
      isStopped = next.stopped ?? (prev ? (changed ? mainVerdicts.get(next.key) === true : prev.stopped === true) : store.stops.has(next.key))
      if (changed) mainVerdicts.delete(next.key)
    }
    // Orca 는 undefined 값이 든 응답을 "JSON 이 아님"으로 거절한다 → 값이 없는 필드는 아예 넣지 않는다
    const { chat: _c, preview: _p, background: _b, stopped: _s, ...base } = next
    const chat = next.chat ?? prev?.chat
    const preview = changed ? undefined : prev?.preview // 상태가 바뀌면 예전 미리보기는 버린다
    const background = changed ? undefined : prev?.background // 백그라운드 판정도 상태가 바뀌면 다시
    // × 로 지운 세션은 다시 일하면 다시 보인다: 상태가 바뀌었거나, 처음 보는 줄(재시작 직후)인데 완료가 아니면 숨김을 푼다.
    // 처음 보는 완료 줄은 저장한 숨김을 따르고, 지운 뒤에 새로 끝난 것인지는 목록을 읽을 때 가린다 (settleMarks)
    if ((prev ? changed : next.state !== 'done') && hidden.delete(next.key)) saveHidden()
    const row: Row = {
      ...base,
      ...(chat ? { chat: true } : {}),
      ...(preview ? { preview } : {}),
      ...(background ? { background } : {}),
      ...(isStopped ? { stopped: true } : {}),
      dismissed: isDismissed,
      since: changed || !prev ? next.since : prev.since
    }
    rows.set(row.key, row)
    if (!row.dismissed) store.dismissed.delete(row.key)
    else if (!store.dismissed.has(row.key)) mark(store.dismissed, row)
    if (!row.stopped) {
      uncheckedStops.delete(row.key)
      store.stops.delete(row.key)
    } else if (!store.stops.has(row.key) || (next.stopped === true && uncheckedStops.has(row.key))) {
      // 이번 실행에서 알게 된 멈춤 (저장해 둔 표시가 있어도 이벤트가 방금 알려 줬으면 새로 적는다). 시각은 mark 와 같은 기준
      uncheckedStops.delete(row.key)
      store.stops.set(row.key, Math.max(Date.now(), row.since))
    }
    if (core.ready) {
      // 새로 끝난 완료(fresh)는 일하다 끝난 것으로 알린다
      const kind = notifyKind(fresh ? 'working' : prev?.state, row.state, row.stopped === true, prev?.stopped === true)
      // 이미 확인했거나 × 로 지운 완료에 판정이 뒤늦게 붙은 것은 알리지 않는다 (상태가 바뀌어 들어온 줄은 위에서 그 표시가 풀려 있다)
      const handled = row.state === 'done' && !changed && (row.dismissed || hidden.has(row.key))
      // 새 완료(fresh)의 멈춤을 그 완료의 이벤트가 이미 알렸으면 또 알리지 않는다 (확인함·× 라서 그때 알리지 못했으면 여기서 알린다)
      const told = fresh && toldStop.delete(row.key) && kind === 'stopped'
      if (kind && !handled && !told) void notify(kind, row)
      if (kind === 'stopped' && !changed && !handled) toldStop.add(row.key)
    }
  }

  const forget = (key: string) => {
    rows.delete(key)
    touchedGen.delete(key)
    mainVerdicts.delete(key)
    listedDone.delete(key)
    toldStop.delete(key)
    screens.forget(key)
    for (const [k, v] of paneAlias) if (v === key) paneAlias.delete(k)
    for (const [k, v] of sessionAlias) if (v === key) sessionAlias.delete(k)
    lastSession.delete(key)
    sessionAt.delete(key)
    sessionUnsure.delete(key)
    chatPanes.delete(key)
  }

  /** 완료 표시를 지워 대기로 옮긴다 (완료가 아니면 아무것도 안 함) */
  const dismiss = (key: string): boolean => {
    const row = rows.get(key)
    if (!row || row.state !== 'done' || row.dismissed) return false
    rows.set(key, { ...row, dismissed: true })
    mark(store.dismissed, row)
    return true
  }
  /** 그 줄들을 확인함으로 내리고, 내린 것이 있으면 저장하고 바로 보낸다 */
  const dismissNow = (keys: readonly string[]): void => {
    if (!keys.filter(dismiss).length) return
    saveDismissed()
    publish(0)
  }

  return { mainVerdicts, listedDone, apply, forget, dismissNow }
}
