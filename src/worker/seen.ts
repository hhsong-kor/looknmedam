// Orca 에서 직접 본 완료를 확인함으로 내린다 (판단은 src/seen.ts, 여기는 언제 판단하고 무엇을 다시 읽을지)
import { lookAt, screenOf, viewStep, type Watch } from '../seen'
import { TIMING } from './config'
import type { Core } from './core'
import type { List } from './list'
import type { Rows } from './rows'
import type { Store } from './store'
import type { Tabs } from './tabs'
import { hasMono, mono } from './time'

export type Seen = ReturnType<typeof createSeen>

export function createSeen(core: Core, { saveDismissed }: Store, { visible, publish }: List, { layoutNow, cliWaiting, layoutRunning, refreshLayout }: Tabs, { dismiss }: Rows) {
  // ── Orca 에서 직접 본 완료 ─────────────────────────────────────────────
  // 패널의 칩을 눌러 열면 바로 확인함으로 옮긴다(openRow). 여기서는 패널을 거치지 않고 Orca 에서 그 세션을 본 경우를 챙긴다:
  // 눈 표시가 붙는 줄(보고 있는 워크스페이스에서 앞에 떠 있는 줄)이 완료·멈춤이면 확인함으로 내린다. 언제 내릴지는 src/seen.ts 가 정한다
  // (가서 머물면 내리고, 보고 있는 화면에서 끝난 것은 다른 곳으로 옮길 때 내린다). 설정 seenByViewing 으로 끈다.
  // 목록·보고 있는 워크스페이스·배치 정보가 바뀔 때마다 한 번씩 판단한다. 기록은 이 워커가 도는 동안만 둔다 (저장하지 않는다)
  // 시각은 단조 시계(mono)로 잰다. 벽시계는 잠자기를 알아채는 데만 쓴다 (seenDue, 배치를 읽는 데 걸린 시간)
  let viewing: ReadonlyMap<string, Watch> = new Map()
  let seenTimer: ReturnType<typeof setTimeout> | null = null
  /** seenTimer 가 울리기로 한 벽시계 시각 */
  let seenDue: number | null = null
  let seenRead: ReturnType<typeof setTimeout> | null = null
  /** 관측이 끊겼다 (컴퓨터가 잠들었다 깬 것으로 보인다): 그 사이는 본 시간이 아니다.
   *  머물던 줄은 모르는 것으로 한 번 판단해 처음으로 돌리고, 지금까지 읽은 배치는 버린다 (focusAt) → 지금부터 새로 읽은 배치로 다시 센다 */
  function seenBreak(): void {
    const now = mono()
    viewing = viewStep(viewing, visible(), () => ({ shown: null, asOf: now }), now, TIMING.seenDwell).next
    core.focusAt = now
    layoutNow()
  }
  function seenCheck(): void {
    if (core.stopped || !core.ready) return
    if (seenTimer) clearTimeout(seenTimer)
    seenTimer = null
    const due = seenDue
    seenDue = null
    // 저장해 둔 설정을 못 읽은 동안에는 꺼 둔 것일 수 있다 → 내리지 않는다.
    // 단조 시계가 없을 때도 내리지 않는다: 벽시계의 차이로는 머문 시간을 확정하지 않는다
    if (!core.prefsRead || !core.prefs.seenByViewing || !hasMono()) {
      viewing = new Map()
      return
    }
    // 머문 시간을 기다리던 판단이 한참 늦었다: 컴퓨터가 잠들었다 깼다 (시계가 그 사이를 세든 안 세든 벽시계로는 늦는다)
    if (due !== null && Date.now() - due > TIMING.seenLate) seenBreak()
    const now = mono()
    const list = visible()
    const screen = screenOf(list, core.focus, core.layout, core.layoutFrom, core.focusAt)
    const res = viewStep(viewing, list, (row) => lookAt(row, screen, now), now, TIMING.seenDwell)
    viewing = res.next
    if (res.seen.filter(dismiss).length) {
      saveDismissed()
      publish(0)
    }
    // 가진 배치 정보가 그 줄을 알게 된 때보다 오래됐다 → 한 번 새로 읽는다 (다 읽으면 refreshLayout 이 여기를 다시 부른다).
    // 읽는 중이면 그 읽기가 끝난 뒤의 판단이 다시 청한다
    if (res.stale && !seenRead && !cliWaiting()) {
      seenRead = setTimeout(() => {
        seenRead = null
        if (!core.stopped && !cliWaiting() && !layoutRunning()) void refreshLayout()
      }, 0)
      ;(seenRead as { unref?: () => void }).unref?.()
    }
    if (res.wakeAt !== null) {
      const wait = Math.max(0, res.wakeAt - now)
      seenDue = Date.now() + wait
      seenTimer = setTimeout(() => {
        seenTimer = null
        seenCheck()
      }, wait)
      ;(seenTimer as { unref?: () => void }).unref?.()
    }
  }

  const stop = () => {
    if (seenTimer) clearTimeout(seenTimer)
    if (seenRead) clearTimeout(seenRead)
  }
  return { seenBreak, seenCheck, stop }
}
