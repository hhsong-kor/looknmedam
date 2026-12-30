// 세션 제목: 쓸모없는 기본 제목을 가려내고, 채팅처럼 제목이 없는 줄은 Orca 세션 기록에서 가져온다
import { cut } from '../sessions'
import type { Core } from './core'
import type { List } from './list'

/** 채팅 세션 제목을 다시 읽는 최소 간격 */
const TITLES_MS = 60_000
/** 에이전트가 대화 이름을 정하기 전에 띄우는 기본 탭 제목 (소문자, 앞 기호 뗀 값) */
const GENERIC_TITLES = new Set(['claude', 'claude code'])

/** 제목이 비었거나, 에이전트 이름·기본 제목("Claude Code" 등) 그대로면 쓸모없는 제목으로 본다
 *  (표시 이름은 패널이 언어에 맞게 붙인다). Claude Code 는 대화 주제를 정하기 전, 또는 주제 요약을 하지 않는
 *  환경(부가 모델 호출을 끈 경우 등)에서 탭 제목을 "✳ Claude Code" 로 둔다 → 앞 기호를 떼고 비교한다 */
export const goodTitle = (title: string | null | undefined, agentName: string | null) => {
  const t = title?.trim()
  if (!t) return ''
  const bare = t.replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase()
  if (!bare || bare === agentName?.trim().toLowerCase() || GENERIC_TITLES.has(bare) || /^terminal(\s+\d+)?$/.test(bare)) return ''
  return t
}
/** 세션 기록 제목은 첫 메시지 앞부분일 수 있다 → 첫 줄만, 짧게 */
const historyTitle = (title: string) => cut(title.split('\n')[0].trim(), 60)

export type Titles = ReturnType<typeof createTitles>

export function createTitles(core: Core, { publish }: List) {
  const { orca, rows, sessionAlias, minor, logError } = core
  // ── 채팅 세션 제목 ─────────────────────────────────────────────────────
  // 채팅 창 에이전트는 터미널 제목이 없어 "claude" 로만 보인다. Orca 세션 기록에서 제목을 가져온다
  let sessionTitles = new Map<string, string>()
  let titlesAt = 0
  let titlesLoading = false
  /** sync 를 붙잡지 않도록 따로 돌고, 끝나면 패널을 갱신한다.
   *  전체 기록은 최근 200개뿐이라 며칠 지난 세션은 빠진다 → 제목이 빈 줄이 있는 워크스페이스는 따로 읽는다 */
  const loadSessionTitles = (workspaceIds: ReadonlySet<string>) => {
    if (titlesLoading || core.stopped || Date.now() - titlesAt < TITLES_MS || minor() < 9) return
    titlesLoading = true
    titlesAt = Date.now()
    void (async () => {
      try {
        const lists = await Promise.all([
          orca.host.call('agent.listSessions', { limit: 200 }),
          ...[...workspaceIds].map((workspaceId) =>
            orca.host.call('agent.listSessions', { workspaceId, limit: 50 }).catch(() => ({ sessions: [] }))
          )
        ])
        const next = new Map<string, string>() // 지금 기록에 있는 것만 둔다 (계속 쌓이지 않게)
        for (const { sessions } of lists) for (const s of sessions) if (s.title?.trim()) next.set(s.sessionId, historyTitle(s.title))
        sessionTitles = next
      } catch (e) {
        logError(`세션 제목을 읽지 못함: ${(e as Error).message}`)
        return
      } finally {
        titlesLoading = false
      }
      let changed = false
      for (const [sessionId, key] of sessionAlias) {
        const row = rows.get(key)
        const title = goodTitle(sessionTitles.get(sessionId), row?.agent ?? null)
        // 채팅 줄, 그리고 탭 제목이 기본값이라 제목이 없는 터미널 줄을 채운다
        if (row && title && !goodTitle(row.title, row.agent)) {
          rows.set(key, { ...row, title })
          changed = true
        }
      }
      if (changed) publish()
    })()
  }

  return { loadSessionTitles, historyTitleOf: (sessionId: string) => sessionTitles.get(sessionId) }
}
