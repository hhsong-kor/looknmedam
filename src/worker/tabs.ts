// 탭 이름과 앞에 있는 탭을 orca 명령으로 읽는다
import type { CliResult } from '../cli'
import { screenOf } from '../seen'
import { focusedKeys } from '../sessions'
import { paneKey, parseLayout, parseNames, sameFront, sameTab, sameTitles, tabName, type Layout } from '../tabs'
import { CLI, TIMING } from './config'
import type { Core } from './core'
import type { List } from './list'
import type { Store } from './store'
import { mono, timerSlot } from './time'

const LAYOUT_ARGS = ['terminal', 'list', '--include-visual-layouts', '--json', '--limit', '100'] as const
/** 탭 표시 이름 (터미널·채팅 에이전트의 title) */
const NAME_ARGS = ['agent', 'list', '--json'] as const
/** 패널의 '살아 있음' 신호(3초마다)가 이만큼 끊기면 패널이 닫혔거나 Orca 가 '응답 없음'으로 멈춘 것 */
export const PANEL_STALE_MS = 7_000

type Got<T> = { ok: true; value: T } | { ok: false; reason: 'none' | 'error'; message: string }
/** orca 명령을 돌려 결과를 해석한다. 실행하지 못했거나 모양이 다르면 그 까닭 */
async function readCli<T>(args: readonly string[], parse: (json: unknown) => T | null): Promise<Got<T>> {
  let res: CliResult
  try {
    res = await CLI.run(args)
  } catch {
    return { ok: false, reason: 'error', message: '실행하지 못함' }
  }
  if (!res.ok) return res
  const value = parse(res.json)
  return value ? { ok: true, value } : { ok: false, reason: 'error', message: '응답 모양이 다름' }
}

export type Tabs = ReturnType<typeof createTabs>

/** later: 나중에 만들어지는 부품의 일 (다시 읽기 앞당기기, Orca 에서 본 완료의 판단) */
export function createTabs(core: Core, { chatPanes }: Store, { visible, publish }: List, later: { syncSoon(): void; seenCheck(): void; seenBreak(): void }) {
  const { rows, logError } = core
  const { syncSoon, seenCheck, seenBreak } = later
  // orca 명령으로 읽은 탭 줄 정보 (아래 '탭 이름·앞에 있는 탭')
  let layoutAt = 0
  /** 마지막으로 읽어 낸 배치 정보 (터미널 id → paneKey·창 제목을 찾을 때 쓴다). 실패해도 TIMING.namesKeep 동안은 둔다 */
  let nameLayout: Layout | null = null
  let nameLayoutAt = 0
  /** 에이전트 목록(orca agent list)의 paneKey → 탭 표시 이름. 채팅과 터미널을 따로 둔다 (실패해도 마지막으로 읽은 값을 둔다) */
  let chatNames = new Map<string, string>()
  let termNames = new Map<string, string>()
  /** 마지막으로 읽기를 시작한 시각과 읽어 낸 시각 */
  let namesAt = 0
  let namesOkAt = 0
  /** 다음 sync 에 이름을 바로 읽어야 한다: 행이 있는 터미널의 자리·제목이 바뀌었거나 터미널 행이 새로 생겼다 */
  let namesStale = false
  /** 이름 읽기가 실패한 뒤 이 시각까지는 다시 읽지 않는다 (배치 정보와 따로) */
  let namesRetryAt = 0
  let namesFailing = false
  /** 마지막 배치 정보 읽기(orca terminal list) 결과. null = 아직 한 번도 안 읽음. 진단 정보의 tabs */
  let cliState: 'ok' | 'none' | 'error' | null = null
  /** 실패한 뒤 이 시각까지는 다시 실행하지 않는다 */
  let cliRetryAt = 0

  // ── 탭 이름·앞에 있는 탭 (orca 명령) ───────────────────────────────────
  // 플러그인 API 에는 탭 이름도, 어느 탭이 앞인지도 없다. 이 컴퓨터의 orca 명령을 실행해 읽는다 (src/cli.ts, 해석은 src/tabs.ts).
  // 명령을 못 쓰면 layout 이 null 로 남아 0.15.1 과 똑같이 보인다. 실패하면 TIMING.cliRetry 동안 다시 실행하지 않는다.
  // 탭 이름은 앞/뒤와 따로 마지막으로 읽어 낸 값(nameLayout)을 쓴다 → 한 번 실패해도 제목이 흔들리지 않는다
  const cliWaiting = () => Date.now() < cliRetryAt
  /** 배치 정보 읽기 실패: 앞/뒤를 버리고(behind 없음) 잠시 쉰다. 오류 로그는 상태가 바뀐 때만 한 번. 탭 이름은 둔다 */
  const cliFailed = (state: 'none' | 'error', message: string) => {
    const hadBehind = !!core.layout && [...core.layout.values()].some((p) => !p.front)
    core.layout = null
    layoutAt = 0
    core.layoutFrom = 0
    cliRetryAt = Date.now() + TIMING.cliRetry
    if (cliState !== state) {
      cliState = state
      logError(`탭 정보를 읽지 못함 (orca 명령): ${message}`)
    }
    if (hadBehind && core.ready) publish(0)
    seenCheck()
  }
  /** 마지막으로 sync 를 앞당긴 시각 (TIMING.renameSync) */
  let renameSyncAt = 0
  let layoutRun: Promise<'changed' | 'same' | false> | null = null
  /** 배치 정보를 읽는다. 한 번에 하나만 돌고, 겹친 요청은 같은 결과를 기다린다. 앞/뒤가 바뀌었으면 'changed' (제목만 바뀐 것은 'same').
   *  quiet: 다시 읽기(sync)가 부른 것 → 그 sync 가 제목을 맞추고 패널에 보내므로 여기서는 알리지 않는다 */
  const refreshLayout = (quiet = false): Promise<'changed' | 'same' | false> => {
    layoutRun ??= (async () => {
      const from = mono()
      const wallFrom = Date.now()
      const got = await readCli(LAYOUT_ARGS, parseLayout)
      if (core.stopped) return false
      if (!got.ok) {
        cliFailed(got.reason, got.message)
        return false
      }
      const next = got.value
      const frontChanged = !sameFront(core.layout, next)
      // 행이 있는 터미널의 자리·제목(창 title 포함)이 바뀌었으면 탭 이름도 바뀌었을 수 있다 → 다음 sync 에 에이전트 목록을 다시 읽는다
      const terms = [...rows.values()].filter((r) => r.terminalId).map((r) => r.terminalId as string)
      if (terms.some((id) => !sameTitles(nameLayout?.get(id), next.get(id)))) namesStale = true
      // 보고 있는 워크스페이스에서 눈에 보이는 탭(자리·탭 title·창 제목)이 바뀌었으면 sync 를 앞당겨 행 제목을 맞춘다.
      // 창 title 만 바뀐 것과 다른 워크스페이스의 탭은 다음 sync 에 맡긴다 (빠른 확인은 멈추지 않으니 앞당기는 일이 끝없이 이어지지 않게)
      const here = focusedKeys(visible(), core.focus)
      const renamed = [...rows.values()].some((r) => r.terminalId && here.has(r.key) && !sameTab(nameLayout?.get(r.terminalId), next.get(r.terminalId)))
      core.layout = next
      layoutAt = Date.now()
      core.layoutFrom = from
      nameLayout = next
      nameLayoutAt = layoutAt
      cliState = 'ok'
      // 읽는 데 명령의 상한보다 오래 걸렸다 (어느 시계로든): 읽는 사이 컴퓨터가 잠들었다 깬 것이다 → 언제의 화면인지 알 수 없다.
      // 눈 표시·탭 이름에는 그대로 쓰지만, Orca 에서 본 완료에는 쓰지 않고 새로 읽는다
      if (Math.max(Date.now() - wallFrom, mono() - from) > TIMING.layoutGap) seenBreak()
      seenCheck()
      if (!quiet && core.ready) {
        // 탭이 바뀐 행이 있으면 다시 읽어 제목을 맞추고(TIMING.renameSync 에 한 번), 앞/뒤가 바뀌었으면 바로 보낸다
        if (renamed && Date.now() - renameSyncAt >= TIMING.renameSync) {
          renameSyncAt = Date.now()
          syncSoon()
        }
        if (frontChanged) publish(0)
      }
      return frontChanged ? 'changed' : 'same'
    })().finally(() => {
      layoutRun = null
    })
    return layoutRun
  }
  /** 탭 표시 이름(터미널·채팅)을 에이전트 목록에서 읽는다.
   *  실패해도 배치 정보·진단 상태는 건드리지 않고 이전 이름을 둔다. 자기 재시도 시각만 둔다.
   *  실패가 TIMING.namesKeep 넘게 이어지면 이름을 모두 버린다 (영영 옛 이름에 묶이지 않게) */
  const refreshNames = async () => {
    namesAt = Date.now()
    namesStale = false // 읽는 사이 생긴 변화는 다시 켜진다
    const got = await readCli(NAME_ARGS, parseNames)
    if (core.stopped) return
    if (got.ok) {
      chatNames = got.value.chat
      termNames = got.value.terminal
      namesOkAt = Date.now()
      namesFailing = false
      return
    }
    namesRetryAt = Date.now() + TIMING.cliRetry
    if (!namesFailing) logError(`탭 이름을 읽지 못함 (orca 명령): ${got.message}`)
    namesFailing = true
    if (Date.now() - namesOkAt >= TIMING.namesKeep) {
      chatNames = new Map()
      termNames = new Map()
    }
  }
  const settle = timerSlot({ unref: true })
  /** 보고 있는 워크스페이스가 바뀌었거나 칩으로 터미널을 연 때: 앞에 있는 탭이 바뀌었을 수 있으니
   *  Orca 가 탭 전환을 반영할 시간(TIMING.focusSettle)을 둔 뒤 한 번 읽는다. 겹친 호출은 하나로.
   *  그때 다른 읽기가 돌고 있으면(전환 전에 시작했을 수 있다) 끝나기를 기다렸다가 새로 읽는다 */
  const layoutNow = () => {
    if (core.stopped) return
    watchFront()
    if (cliWaiting() || settle.pending) return
    settle.set(() => {
      if (core.stopped || cliWaiting()) return
      // 지금 돌고 있는 읽기는 탭 전환 전에 시작한 것일 수 있다 → 그 결과에 얹히지 않고, 끝난 뒤 새로 읽는다
      const running = layoutRun
      if (!running) return void refreshLayout()
      void running
        .catch(() => {})
        .then(() => {
          if (!core.stopped && !cliWaiting() && !layoutRun) void refreshLayout()
        })
    }, TIMING.focusSettle)
  }

  // 앞 탭 빠른 확인: 패널이 살아 있고 보이며, 보고 있는 워크스페이스에 터미널·채팅 행이 있고 그 워크스페이스의 터미널 탭이 둘 이상일 때만
  // TIMING.front 간격으로 돈다. 터미널 탭이 하나면 앞/뒤(Pane.front)도, 채팅의 앞/뒤를 정하는 Pane.sure 도 바뀔 수 없다.
  // Orca 는 같은 워크스페이스 안에서 탭을 바꾼 것을 플러그인에 알리지 않으므로 (workspace.changed 는 워크스페이스·터미널 목록이 바뀔 때만 온다)
  // 앞/뒤가 오래 그대로여도 늦추거나 멈추지 않는다. 조건이 깨져 쉬던 확인은 패널의 '살아 있음' 신호(3초마다)·워크스페이스를 바꾼 때·sync 가 다시 시작한다
  let frontTimer: ReturnType<typeof setTimeout> | null = null
  const frontWanted = () => {
    if (core.stopped || cliWaiting() || !core.panelVisible || Date.now() - core.panelAliveAt >= PANEL_STALE_MS) return false
    const list = visible()
    const screen = screenOf(list, core.focus, core.layout, core.layoutFrom)
    if (!list.some((r) => screen.here?.has(r.key) && (r.terminalId || r.chat))) return false
    // 그 워크스페이스의 터미널(행이 없는 셸 탭 포함)을 탭으로 센다. 배치에 없는 터미널은 따로 센다 (모르면 읽어 본다)
    return screen.tabs >= 2
  }
  /** 다음 빠른 확인을 예약한다 (돌고 있거나 조건이 안 맞으면 그대로) */
  function watchFront() {
    if (frontTimer || !frontWanted()) return
    frontTimer = setTimeout(async () => {
      try {
        if (frontWanted()) await refreshLayout()
      } finally {
        // 예외가 나도 다음 예약은 한다
        frontTimer = null
        watchFront()
      }
    }, TIMING.front)
    ;(frontTimer as { unref?: () => void }).unref?.()
  }
  /** orca 명령을 TIMING.cliWait 까지만 기다린다. 그 안에 안 끝났으면 true */
  const isLate = async (run: Promise<unknown>): Promise<boolean> => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<boolean>((r) => {
      timer = setTimeout(() => r(true), TIMING.cliWait)
    })
    try {
      return await Promise.race([run.then(() => false), late])
    } finally {
      clearTimeout(timer)
    }
  }
  /** 탭 이름 명령이 도는 중 (늦어져 sync 가 먼저 지나갔을 때 겹쳐 띄우지 않게) */
  let namesRunning = false

  /** 다시 읽기(sync)가 목록을 맞추기 전에 부른다 */
  const readForSync = async (): Promise<void> => {
    // 탭 이름을 제목에 쓰려고 배치 정보를 먼저 읽는다 (보통 0.2초, 길어야 TIMING.cliWait).
    // 늦으면 목록부터 맞추고, 다 읽었을 때 한 번 더 돌아 앞/뒤와 이름을 맞춘다
    let layoutLate = false
    if (Date.now() - layoutAt >= TIMING.layoutFresh && !cliWaiting()) {
      const run = refreshLayout(true)
      layoutLate = await isLate(run)
      if (layoutLate) void run.then((done) => { if (done) syncSoon() })
    }
    if (core.stopped) return
    // 이어서 탭 표시 이름(에이전트 목록). 터미널 이름은 배치 정보가 있고 터미널 행이 있을 때(첫 sync 는 행을 아직 모른다),
    // 채팅 이름은 paneKey 를 아는 채팅 행이 있을 때만. namesStale 이거나 TIMING.names 가 지났을 때만 읽는다
    const termWanted = !!nameLayout?.size && (!core.ready || [...rows.values()].some((r) => r.terminalId))
    // 배치 정보가 늦는 중이면 같은 이유로 늦을 테니 다음 sync 로 미룬다
    const readNames =
      !layoutLate && !namesRunning && (termWanted || chatPanes.size > 0) && Date.now() >= namesRetryAt && (namesStale || Date.now() - namesAt >= TIMING.names)
    if (readNames) {
      namesRunning = true
      const run = refreshNames().finally(() => { namesRunning = false })
      if (await isLate(run)) void run.then(() => { if (!namesFailing) syncSoon() })
    }
    if (core.stopped) return
    // 배치 정보를 못 읽는 일이 TIMING.namesKeep 넘게 이어지면 탭 이름도 버린다 (영영 옛 이름에 묶이지 않게)
    if (nameLayout && !core.layout && Date.now() - nameLayoutAt >= TIMING.namesKeep) nameLayout = null
  }

  const stop = () => {
    if (frontTimer) clearTimeout(frontTimer)
    settle.stop()
  }
  /** 새 터미널 행이 생겼다. 그 창의 이름이 목록에 없으면(배치에 그 터미널이 없을 때 포함) 다음 sync 에 이름을 읽는다 */
  const newTerminal = (terminalId: string) => {
    if (!termNames.has(paneKey(nameLayout?.get(terminalId)))) namesStale = true
  }
  /** 지금 아는 탭 이름을 찾는 함수들. 행을 맞추는 사이 빠른 확인이 배치를 바꿔도 이름(termNames)과 어긋나지 않게, 부른 때의 배치를 잡아 둔다 */
  const namesNow = () => {
    const placed = nameLayout
    return {
      terminal: (terminalId: string) => (placed ? tabName(placed, termNames, terminalId) : ''),
      chat: (key: string) => chatNames.get(chatPanes.get(key) ?? key)
    }
  }
  return { refreshLayout, layoutRunning: () => layoutRun !== null, cliWaiting, layoutNow, watchFront, newTerminal, namesNow, readForSync, cliState: () => cliState, stop }
}
