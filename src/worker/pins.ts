// 책갈피와 지금 목록의 줄을 잇는다: 어느 줄이 그 세션인지, 줄이 없으면 누를 때 무엇이 되는지, 꽂고 빼기
import { RESUMABLE } from '../closed'
import { addPin, MAX_PINS, pinOf, PINS_KEY, removePin, type Pin, type PinView } from '../pins'
import { expired, type Row } from '../sessions'
import type { PluginRequests } from 'orca'
import { errorCode, type Core } from './core'
import type { Store } from './store'
import { inTurn } from './time'

export type Pins = ReturnType<typeof createPins>

export function createPins(core: Core, store: Store) {
  const { orca, rows, names, isBot, sessionOf, removedWorkspaces, closedOn, logError } = core
  const { hidden, unloaded, load } = store
  /** 책갈피의 세션 id → 그 세션의 줄 key. 같은 세션이 두 탭에 있으면 처음 고른 줄에 머문다 (다시 읽을 때마다 오가지 않게) */
  const pinRows = new Map<string, string>()
  /** 책갈피에서 이어 열었지만 아직 줄이 없는 세션 → 그 터미널 id (에이전트가 상태를 알리기 전) */
  const openedPins = new Map<string, { terminalId: string; at: number }>()
  /** 이번 실행에서 뺀 책갈피. 줄이 없는 것도 되돌릴 수 있게 둔다 */
  const removedPins = new Map<string, Pin>()

  /** 그 책갈피의 줄 (지금 그 세션이 도는 탭·채팅). 없으면 undefined */
  const pinRow = (sessionId: string): Row | undefined => {
    const was = pinRows.get(sessionId)
    if (was !== undefined && rows.has(was) && sessionOf(was) === sessionId) return rows.get(was)
    // 같은 세션이 두 탭에 있으면 목록에 보이던 줄부터 (× 로 지웠거나 보관 기간이 지난 줄을 되살리지 않게)
    const same = [...rows.values()].filter((r) => sessionOf(r.key) === sessionId)
    const row = same.find((r) => !hidden.has(r.key) && !expired(r, Date.now(), core.keepMs)) ?? same[0]
    if (row) pinRows.set(sessionId, row.key)
    else pinRows.delete(sessionId)
    return row
  }
  const pinKeys = () => new Set(store.pins.map((p) => pinRow(p.sessionId)?.key))

  /** agent.resume 으로 대화를 이어 열 수 있는가. 채팅은 안 된다: 플러그인 API 에는 채팅을 여는 방법이 없고, agent.resume 은 늘 새 터미널에서 연다 */
  const canResume = (p: Pin): boolean => closedOn() && !p.chat && !!p.workspaceId && !!p.agent && RESUMABLE.has(p.agent)
  const pinView = (p: Pin): PinView => {
    const row = pinRow(p.sessionId)
    if (row) return { ...pinOf(row, p.sessionId, p), key: row.key }
    const ws = p.workspaceId
    const { project, bot: _b, ...rest } = p
    const base = { ...rest, workspaceName: (ws && names.get(ws)) || p.workspaceName, ...(isBot(ws, p) ? { bot: true as const } : project ? { project } : {}) }
    if (openedPins.has(p.sessionId)) return { ...base, open: 'opened' }
    // 그 워크스페이스를 못 읽었으면 닫혔는지 알 수 없다
    if (ws && (core.unread.has(ws) || (!names.has(ws) && !core.listedAll && !removedWorkspaces.has(ws)))) return { ...base, open: 'checking' }
    if (!ws || !names.has(ws)) return { ...base, open: 'none' }
    return { ...base, open: canResume(p) ? 'resume' : 'workspace' }
  }

  const turns = inTurn()
  /** 책갈피를 바꾼다. 온 차례대로 하나씩, 저장이 된 뒤에만 바뀐 것으로 친다. 저장해 둔 것을 아직 못 읽었으면 먼저 읽고,
   *  못 읽거나 못 쓰면 실패한다 (빈 목록이나 일부로 저장해 둔 책갈피를 덮지 않게) */
  const changePins = (change: (now: readonly Pin[]) => readonly Pin[]): Promise<void> =>
    turns.run(async () => {
      if (unloaded.has(PINS_KEY)) await load(PINS_KEY)
      const next = change(store.pins)
      if (next === store.pins) return
      await orca.storage.set(PINS_KEY, [...next])
      store.pins = next
    })
  /** 줄이 있는 책갈피의 이름·워크스페이스를 지금 것으로 맞춰 둔다 (탭을 닫은 뒤에도 마지막 이름으로 보이게). 못 쓰면 다음 다시 읽기 때 또 한다 */
  const refreshPins = () => {
    if (unloaded.has(PINS_KEY)) return
    changePins((now) => {
      const next = now.map((p) => {
        const row = pinRow(p.sessionId)
        return row ? pinOf(row, p.sessionId, p) : p
      })
      return JSON.stringify(next) === JSON.stringify(now) ? now : next
    }).catch(() => {})
  }
  /** 이어 연 탭이 아직 있는지 본다: 줄이 생겼거나 탭이 닫혔으면 '열림' 표시를 거둔다 */
  const checkOpenedPins = async (): Promise<void> => {
    for (const [sessionId, { terminalId }] of [...openedPins]) {
      const pin = store.pins.find((p) => p.sessionId === sessionId)
      if (!pin?.workspaceId || rows.has(terminalId) || pinRow(sessionId)) {
        openedPins.delete(sessionId)
        continue
      }
      try {
        const res = await orca.host.call('terminal.list', { workspaceId: pin.workspaceId })
        if (!res.truncated && !res.terminals.some((x) => x.id === terminalId)) openedPins.delete(sessionId)
      } catch {} // 확인하지 못했다: 다음 다시 읽기 때 또 본다
    }
  }

  /** 책갈피를 꽂거나 뺀다 (패널의 pins.set). 바뀌었는지, 아니면 왜 안 됐는지를 돌려준다 */
  const setPin = async ({ sessionId, on, at, key }: PluginRequests['pins.set']['input']): Promise<PluginRequests['pins.set']['output']> => {
    let refused: 'full' | 'gone' | null = null
    let dropped: Pin | undefined
    try {
      await changePins((now) => {
        if (!on) {
          dropped = now.find((p) => p.sessionId === sessionId)
          return removePin(now, sessionId)
        }
        if (now.some((p) => p.sessionId === sessionId)) return now
        if (key !== undefined && rows.has(key) && sessionOf(key) === sessionId) pinRows.set(sessionId, key)
        const row = pinRow(sessionId)
        const pin = row ? pinOf(row, sessionId) : removedPins.get(sessionId)
        refused = !pin ? 'gone' : now.length >= MAX_PINS ? 'full' : null
        return pin && !refused ? addPin(now, pin, at) : now
      })
    } catch (e) {
      logError(`책갈피 저장 실패: ${errorCode(e) ?? 'error'}`)
      return { ok: false as const, reason: 'storage' as const }
    }
    if (refused) return { ok: false as const, reason: refused }
    if (dropped) removedPins.set(sessionId, dropped)
    if (on) removedPins.delete(sessionId)
    return { ok: true as const }
  }

  return { openedPins, pinRow, pinKeys, canResume, pinView, refreshPins, checkOpenedPins, setPin }
}
