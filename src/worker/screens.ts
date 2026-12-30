// 터미널 화면을 읽어 알아내는 것: 승인 대기 미리보기, 허용한 뒤 다시 일하는지, 백그라운드 셸만 도는지
import { backgroundShells, hasQuestion, previewLines, waitScreen, type Row } from '../sessions'
import { PREVIEW_LINES, TIMING, WAIT_LINES } from './config'
import { isWaiting, type Core } from './core'
import type { List } from './list'
import { sleep } from './time'

/** 승인 대기로 바뀐 뒤 화면이 그려질 때까지 기다렸다 읽는 시간, 읽기 사이 간격, 한 승인 대기당 최대 읽기 횟수 */
const PREVIEW_DELAY_MS = 700
const PREVIEW_GAP_MS = 200
const PREVIEW_TRIES = 2
/** 작업 중이 이만큼 이어진 터미널부터, 이 간격으로 맨 아래 줄을 읽어 백그라운드 셸만 도는지 본다 */
const BG_MIN_MS = 60_000
const BG_CHECK_MS = 60_000

/** 승인 대기 중인 줄을 화면으로 본 결과. state 는 Orca 가 준 상태(되돌릴 때 쓴다), resumedAt 은 작업 중으로 바꾼 시각 */
/** 승인 대기 하나에서 화면으로 알아낸 것.
 *  sawDialog: 이 대기에서 승인 창을 봤다. resumedAt: 승인 창이 사라지고 일하는 표시가 보여 작업 중으로 바꾼 시각.
 *  waitSince: 바꾸기 전 승인 대기의 since (되돌릴 때 쓴다). unsure: 바꾼 뒤 일하는 표시도 승인 창도 안 보인 횟수 */
type Wait = { state: 'blocked' | 'waiting'; sawDialog: boolean; resumedAt?: number; waitSince?: number; unsure?: number }

export type Screens = ReturnType<typeof createScreens>

export function createScreens(core: Core, { publish, notify }: List) {
  const { orca, rows, logError, retryAfter } = core
  /** 승인 대기 중인 줄을 화면으로 본 결과 (아래 '허용한 뒤 다시 일하는지') */
  const waits = new Map<string, Wait>()
  /** 승인 대기 화면을 마지막으로 읽은 시각 (오래 이어진 대기는 드물게 읽는다) */
  const waitReadAt = new Map<string, number>()
  /** Orca 가 승인 대기를 다시 알려, 드물게 읽는 중이어도 다음 바퀴에 꼭 볼 줄 */
  const waitUrgent = new Set<string>()
  let waitResyncAt = 0

  // ── 승인 대기 미리보기 ─────────────────────────────────────────────────
  // 승인을 기다리는 터미널의 마지막 몇 줄을 읽어 칩 아래에 보여 준다 (무엇을 묻는지).
  // 승인 창이 그려질 시간을 조금 준 뒤 읽고, 질문이 안 보이면 한 번만 더 읽는다
  const previewed = new Map<string, { since: number; tries: number; asked: boolean }>()
  let previewing = false
  let previewAgain = false
  let previewRetry: ReturnType<typeof setTimeout> | null = null
  const needsPreview = (row: Row) => {
    if (!(row.state === 'blocked' || row.state === 'waiting') || !row.terminalId) return false
    const p = previewed.get(row.key)
    return !p || p.since !== row.since || (!p.asked && p.tries < PREVIEW_TRIES)
  }
  const refreshPreviews = async (): Promise<void> => {
    if (core.stopped) return
    if (previewing) {
      previewAgain = true // 읽는 중에 들어온 요청은 끝난 뒤 한 번 더
      return
    }
    previewing = true
    try {
      do {
        previewAgain = false
        if (![...rows.values()].some(needsPreview)) break
        await sleep(PREVIEW_DELAY_MS)
        for (const row of [...rows.values()]) {
          if (core.stopped) return
          if (!needsPreview(row)) continue
          const p = previewed.get(row.key)
          const tries = p && p.since === row.since ? p.tries + 1 : 1
          let lines: string[]
          try {
            lines = (await orca.host.call('terminal.read', { terminalId: row.terminalId as string, maxLines: PREVIEW_LINES })).lines
          } catch (e) {
            logError(`터미널을 읽지 못함: ${(e as Error).message}`)
            if ((e as { code?: string }).code === 'rate_limited') {
              // 한도에 걸리면 멈추고 기다렸다가 다시 (이번 줄은 읽은 것으로 치지 않는다)
              if (!previewRetry) previewRetry = setTimeout(() => { previewRetry = null; void refreshPreviews() }, retryAfter(e))
              return
            }
            previewed.set(row.key, { since: row.since, tries: PREVIEW_TRIES, asked: false }) // 다른 실패는 다시 시도하지 않음
            continue
          }
          seeScreen(row.key, lines, row.since) // 승인 창을 봤는지 적어 둔다 (허용한 뒤 다시 일하는지 볼 때 쓴다)
          const now = rows.get(row.key)
          if (!now || now.since !== row.since) continue // 읽는 사이 상태가 바뀜 → 다음 바퀴에서
          const preview = previewLines(lines)
          previewed.set(row.key, { since: row.since, tries, asked: hasQuestion(preview) })
          if (preview.length) {
            rows.set(row.key, { ...now, preview })
            publish()
          }
          await sleep(PREVIEW_GAP_MS)
        }
      } while (!core.stopped && (previewAgain || [...rows.values()].some(needsPreview)))
    } finally {
      previewing = false
    }
  }

  // ── 허용한 뒤 다시 일하는지 (화면으로 추정) ───────────────────────────
  // Orca 는 승인 창에서 허용을 눌러도, 허용한 도구가 끝날 때까지 상태를 승인 대기로 둔다 (그 사이에는 훅 신호가 없다).
  // 오래 걸리는 명령을 허용하면 그동안 내내 '승인 필요'로 보인다 (issue #4). 그래서 승인 대기 중인 터미널을
  // TIMING.waitCheck 마다 다시 읽어, 봤던 승인 창이 사라지고 일하는 표시가 보이면 작업 중으로 바꾼다.
  // 화면 글자로 하는 추정이므로
  //  - 승인 창을 본 적이 있는 대기에만 쓴다 (승인을 터미널 밖에서 받는 대기는 건드리지 않는다)
  //  - 바꾼 뒤에도 Orca 가 승인 대기인 동안은 계속 읽어, 승인 창이 다시 뜨거나 일하는 표시가 사라지면 승인 필요로 되돌린다
  let waitTimer: ReturnType<typeof setTimeout> | null = null
  let waitChecking = false
  const watched = (row: Row) => !!row.terminalId && (isWaiting(row.state) || waits.get(row.key)?.resumedAt !== undefined)
  /** 터미널 화면을 한 번 읽은 결과를 그 줄에 반영한다. since 는 읽기 시작할 때 그 줄의 since,
   *  strict 는 Orca 가 방금 승인 대기를 다시 알려서 읽은 경우 */
  const seeScreen = (key: string, lines: readonly string[], since: number, strict = false) => {
    const row = rows.get(key)
    if (!row || row.since !== since) return // 읽는 사이 상태가 바뀌었다 → 옛 화면이므로 버린다
    const w = waits.get(key)
    const screen = waitScreen(lines)
    if (isWaiting(row.state)) {
      if (screen === 'dialog') waits.set(key, { state: row.state, sawDialog: true })
      else if (screen === 'busy' && w?.sawDialog) {
        const now = Date.now()
        const { preview: _p, ...rest } = row
        waits.set(key, { state: row.state, sawDialog: true, resumedAt: now, waitSince: row.since })
        rows.set(key, { ...rest, state: 'working', since: now })
        publish()
      }
      return
    }
    if (w?.resumedAt === undefined) return
    if (screen === 'busy') {
      if (w.unsure) waits.set(key, { ...w, unsure: 0 })
      return
    }
    // 일하는 표시가 한 번 안 보인 것은 화면을 다시 그리는 중일 수 있다 → 한 번 더 본다.
    // 다만 Orca 가 방금 승인 대기를 다시 알린 참이면(strict) 작업 중이라는 근거가 없으므로 바로 Orca 를 따른다
    if (screen === null && !w.unsure && !strict) {
      waits.set(key, { ...w, unsure: 1 })
      return
    }
    // 승인 창이 다시 떴거나(같은 턴의 다음 도구가 또 묻는다. Orca 는 계속 승인 대기라 새 이벤트가 안 올 수 있다),
    // 일하는 표시가 두 번 내리 안 보인다(작업 중이라는 근거가 사라졌다) → Orca 가 알려 준 승인 대기로 되돌린다
    const again = screen === 'dialog'
    const now = Date.now()
    const { background: _b, ...rest } = row
    // 다시 뜬 승인 창은 새로 묻는 것이니 지금부터, 근거가 사라진 것은 같은 대기이니 원래 시각부터 센다
    const back: Row = { ...rest, state: w.state, since: again ? now : w.waitSince ?? now }
    waits.set(key, { state: w.state, sawDialog: true })
    rows.set(key, back)
    if (!again) previewed.delete(key) // 같은 시각으로 되돌리므로, 미리보기는 다시 읽게 한다
    // 다시 뜬 승인 창만 알린다. 방금 허용을 누른 직후면 사람이 보고 있으니 그때도 알리지 않는다
    if (again && core.ready && now - w.resumedAt >= TIMING.renotifyAfter) void notify('waiting', back)
    publish()
    void refreshPreviews()
  }

  const checkWaits = async (): Promise<void> => {
    waitChecking = true
    let delay = TIMING.waitCheck
    try {
      for (const { key } of [...rows.values()]) {
        if (core.stopped) return
        const row = rows.get(key)
        const urgent = waitUrgent.delete(key) // 더는 보지 않는 줄의 표시도 여기서 지운다
        if (!row || !watched(row)) continue
        const now = Date.now()
        // 오래 이어진 줄은 드물게 읽는다. 다만 Orca 가 방금 승인 대기를 다시 알린 줄과,
        // 일하는 표시가 안 보여 한 번 더 확인해야 하는 줄은 바로 본다
        const soon = urgent || !!waits.get(key)?.unsure
        if (!soon && now - row.since >= TIMING.waitSlowAfter && now - (waitReadAt.get(key) ?? 0) < TIMING.waitSlow) continue
        waitReadAt.set(key, now)
        let lines: string[]
        try {
          lines = (await orca.host.call('terminal.read', { terminalId: row.terminalId as string, maxLines: WAIT_LINES })).lines
        } catch (e) {
          if (urgent) waitUrgent.add(key) // 못 읽었으니 다음 바퀴에 다시 바로 본다
          if ((e as { code?: string }).code === 'rate_limited') {
            // 한도에 걸리면 이번 바퀴는 그만두고, 알려 준 시간만큼 쉬었다가 다시 돈다
            delay = Math.max(delay, retryAfter(e))
            break
          }
          await sleep(PREVIEW_GAP_MS) // 닫힌 터미널 등 다른 실패: 이 줄은 다음 바퀴에 다시 본다
          continue
        }
        if (core.stopped) return
        seeScreen(key, lines, row.since, urgent)
        await sleep(PREVIEW_GAP_MS)
      }
    } finally {
      waitChecking = false
      watchWaits(delay)
    }
  }
  /** 볼 줄(승인 대기, 또는 화면을 보고 작업 중으로 바꿔 둔 줄)이 있는 동안만 돈다 */
  const watchWaits = (delay = TIMING.waitCheck) => {
    if (core.stopped || waitTimer || waitChecking || ![...rows.values()].some(watched)) return
    waitTimer = setTimeout(() => {
      waitTimer = null
      void checkWaits()
    }, delay)
    ;(waitTimer as { unref?: () => void }).unref?.()
  }

  // ── 백그라운드 셸만 도는 '작업 중' 가려내기 ───────────────────────────
  // Claude Code 는 답을 끝냈어도 백그라운드 셸(띄워 둔 서버 등)이 살아 있으면 계속 '작업 중'으로 보고한다.
  // 플러그인 API 에는 그 구분이 없어서, 오래 작업 중인 터미널의 맨 아래 줄을 가끔 읽어 추정한다
  const bgCheckedAt = new Map<string, number>()
  let bgChecking = false
  const needsBgCheck = (row: Row, now: number) =>
    row.state === 'working' &&
    !!row.terminalId &&
    now - row.since >= BG_MIN_MS &&
    now - (bgCheckedAt.get(row.key) ?? 0) >= BG_CHECK_MS
  const checkBackground = async (): Promise<void> => {
    if (bgChecking || core.stopped) return
    bgChecking = true
    try {
      for (const row of [...rows.values()]) {
        if (core.stopped) return
        if (!needsBgCheck(row, Date.now())) continue
        bgCheckedAt.set(row.key, Date.now())
        let lines: string[]
        try {
          lines = (await orca.host.call('terminal.read', { terminalId: row.terminalId as string, maxLines: 30 })).lines
        } catch (e) {
          if ((e as { code?: string }).code === 'rate_limited') {
            bgCheckedAt.delete(row.key) // 이번 것은 읽지 못했으니 다음 바퀴에 다시
            return
          }
          continue
        }
        const now = rows.get(row.key)
        if (!now || now.state !== 'working' || now.since !== row.since) continue // 읽는 사이 상태가 바뀜
        const shells = backgroundShells(lines)
        if ((shells ?? undefined) !== now.background) {
          const { background: _b, ...rest } = now
          rows.set(row.key, shells ? { ...rest, background: shells } : rest)
          publish()
        }
        await sleep(PREVIEW_GAP_MS)
      }
    } finally {
      bgChecking = false
    }
  }

  /** 화면을 보고 작업 중으로 바꿔 둔 시각 (그런 줄이 아니면 undefined) */
  const resumedAt = (key: string) => waits.get(key)?.resumedAt
  /** 작업 중으로 바꿔 둔 줄에 Orca 가 승인 대기를 다시 알렸다: 화면을 바로 다시 본다. 목록도 다시 읽을 때가 됐으면 true */
  const waitAgain = (key: string): boolean => {
    waitUrgent.add(key)
    watchWaits()
    if (Date.now() - waitResyncAt < TIMING.waitResync) return false
    waitResyncAt = Date.now()
    return true
  }
  /** 화면으로 한 추정을 버린다 */
  const forgetWait = (key: string) => waits.delete(key)
  /** 목록에서 빠진 줄의 기록을 모두 버린다 */
  const forget = (key: string) => {
    previewed.delete(key)
    waits.delete(key)
    waitReadAt.delete(key)
    waitUrgent.delete(key)
    bgCheckedAt.delete(key)
  }
  const stop = () => {
    if (previewRetry) clearTimeout(previewRetry)
    if (waitTimer) clearTimeout(waitTimer)
  }
  return { refreshPreviews, checkBackground, watchWaits, resumedAt, waitAgain, forgetWait, forget, stop }
}
