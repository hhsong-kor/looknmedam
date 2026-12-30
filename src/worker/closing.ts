// 목록에서 빠진 줄 가운데 터미널까지 닫힌 것을 '최근에 닫은 세션'에 넣는다
import { addClosed, CLOSED_MAX, RESUMABLE, type Closed } from '../closed'
import type { Row } from '../sessions'
import { TIMING } from './config'
import type { Core } from './core'
import type { Store } from './store'

export type Candidate = { entry: Closed; terminalId: string; at: number }

export type Closing = ReturnType<typeof createClosing>

export function createClosing(core: Core, store: Store) {
  const { orca, rows, names, sessionAlias, lastSession, closedOn } = core
  const { saveClosed } = store
  /** 아직 넣지 못한 후보. 다음 sync 에서 다시 확인한다 (TIMING.closedWait 까지).
   *  - 터미널 목록을 못 읽었다 (요청 한도 등)
   *  - 터미널이 아직 있다: 탭을 닫으면 Orca 의 에이전트 목록에서 줄이 터미널보다 먼저 빠질 수 있다.
   *    탭은 둔 채 에이전트만 끝낸 경우도 여기 머물다가 기한이 지나면 버린다 (그 탭을 기한 안에 닫으면 넣는다)
   *  줄은 이미 목록에서 지웠으므로 여기 두지 않으면 다시 잡을 길이 없다 */
  let pendingClosed: Candidate[] = []
  /** 목록에서 빠지는 줄이 '다시 열 수 있게 닫힌 세션'의 후보인가: 터미널 줄(채팅 아님), 세션 id 를 알고,
   *  agent.resume 이 받는 에이전트, 워크스페이스가 아직 있다. 터미널이 정말 없어졌는지는 recordClosed 가 본다 */
  const closedCandidate = (row: Row): Candidate | null => {
    const sessionId = lastSession.get(row.key)
    if (!closedOn() || !row.terminalId || row.chat || !sessionId || !row.agent || !RESUMABLE.has(row.agent)) return null
    if (!row.workspaceId || !names.has(row.workspaceId)) return null
    return {
      terminalId: row.terminalId,
      at: Date.now(),
      entry: {
        sessionId,
        agent: row.agent,
        workspaceId: row.workspaceId,
        workspaceName: row.workspaceName,
        ...(row.project ? { project: row.project } : {}),
        title: row.title,
        closedAt: 0 // 넣을 때 정한다
      }
    }
  }

  /** 목록에서 빠진 줄 가운데 터미널까지 없어진 것만 칸에 넣는다.
   *  워크스페이스를 재웠거나 탭은 둔 채 에이전트만 끝낸 경우는 터미널이 남아 있어 넣지 않는다 (TIMING.closedWait 안에 그 탭이 닫히면 넣는다).
   *  터미널 목록을 못 읽었거나 잘려 와서 확인할 수 없으면 넣지 않고, 다음 sync 에서 다시 확인한다. 바뀌었으면 true */
  const recordClosed = async (gone: readonly Candidate[]): Promise<boolean> => {
    const now = Date.now()
    // 지난번에 넣지 못한 후보: 오래됐거나, 그 사이 다시 나타났거나, 워크스페이스가 없어졌거나,
    // 그 터미널에서 다른 줄이 돌고 있으면(같은 탭에서 새로 시작) 버린다
    const retry = pendingClosed.filter(
      (g) => now - g.at < TIMING.closedWait && !sessionAlias.has(g.entry.sessionId) && names.has(g.entry.workspaceId) && !rows.has(g.terminalId)
    )
    pendingClosed = []
    const byWorkspace = new Map<string, Candidate[]>()
    for (const g of [...retry, ...gone]) byWorkspace.set(g.entry.workspaceId, [...(byWorkspace.get(g.entry.workspaceId) ?? []), g])
    let changed = false
    for (const [workspaceId, list] of byWorkspace) {
      let ids: Set<string> | null = null
      try {
        const res = await orca.host.call('terminal.list', { workspaceId })
        if (Array.isArray(res?.terminals) && !res.truncated) ids = new Set(res.terminals.map((x) => x.id))
      } catch {}
      if (core.stopped) return changed
      if (!ids) {
        pendingClosed.push(...list)
        continue
      }
      for (const g of list) {
        const { entry, terminalId } = g
        if (sessionAlias.has(entry.sessionId)) continue // 읽는 사이 같은 세션이 다시 나타났다
        if (ids.has(terminalId)) {
          pendingClosed.push(g) // 터미널이 아직 있다: 닫히는 중일 수 있어 다음 sync 에서 다시 본다
          continue
        }
        // 책갈피를 꽂은 것은 칸에 보이지 않는다 → 보이는 것이 줄지 않게 그만큼 더 둔다
        const pinned = new Set(store.pins.map((p) => p.sessionId))
        store.closed = addClosed(store.closed, { ...entry, closedAt: Date.now() }, CLOSED_MAX + [entry, ...store.closed].filter((c) => pinned.has(c.sessionId)).length)
        changed = true
      }
    }
    if (changed) saveClosed()
    return changed
  }

  return { closedCandidate, recordClosed, hasPending: () => pendingClosed.length > 0 }
}
