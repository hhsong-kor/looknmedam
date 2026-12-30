// 책갈피: 다시 찾아올 세션에 담이의 리본을 꽂아 둔다. 여기는 목록을 다루는 순수 함수만 둔다 (저장은 src/worker/pins.ts, 이어 열기는 src/worker/open.ts, 그리기는 groups.ts·chips.ts).
//
// 책갈피는 에이전트의 세션 id 로 기억한다. 터미널 id 와 paneKey 는 탭을 다시 열거나 Orca 를 다시 시작하면 바뀔 수 있지만,
// 세션 id 는 대화 자체의 것이라 그대로이고 이어 열 때(agent.resume) 쓰는 값과 같다.
// 세션 id 를 모르는 줄에는 꽂을 수 없다: 나중에 같은 세션인지 확실히 알 길이 없어, 다른 세션에 붙을 수 있다.
// 같은 탭에서 새 대화를 시작하면(/clear) 책갈피는 따라가지 않고 꽂아 둔 대화에 남는다.
import type { Row } from './sessions'

/** 저장하는 책갈피 하나. 줄이 없을 때(탭이 닫힘)도 그리고 이어 열 수 있을 만큼만 둔다. 순서는 배열의 순서 */
export type Pin = {
  sessionId: string
  agent: string | null
  title: string
  /** workspace.list 의 id. 모르면 null */
  workspaceId: string | null
  workspaceName: string
  project?: string
  /** Orca 봇의 세션 (Row 의 bot 과 같다: project 는 두지 않는다) */
  bot?: true
  /** Orca 채팅. 플러그인 API 로는 채팅을 다시 열 수 없어 워크스페이스만 연다 */
  chat?: true
}

/** 줄이 없는 책갈피를 누르면 되는 일.
 *  resume: 새 탭에서 대화를 이어 연다 · workspace: 워크스페이스를 연다 (채팅, 이어 열 수 없는 에이전트) ·
 *  opened: 방금 이어 연 탭이 있다 (에이전트가 아직 상태를 알리지 않아 줄이 없다) · checking: 그 워크스페이스를 아직 못 읽었다 · none: 워크스페이스가 목록에 없다 */
export type PinOpen = 'resume' | 'workspace' | 'opened' | 'checking' | 'none'

/** 패널에 보내는 책갈피. key 는 지금 그 세션의 줄 (있을 때만), open 은 줄이 없을 때만 */
export type PinView = Pin & { key?: string; open?: PinOpen }

export const PINS_KEY = 'pins'
/** 꽂을 수 있는 개수. 넘으면 새로 꽂는 것을 거절한다 (꽂아 둔 것을 저절로 버리지 않는다) */
export const MAX_PINS = 30

const text = (v: unknown): v is string => typeof v === 'string' && v.length > 0

/** 저장해 둔 값을 읽는다. 순서는 그대로, 모양이 틀린 항목과 겹친 세션은 버린다 */
export function parsePins(v: unknown): Pin[] {
  if (!Array.isArray(v)) return []
  const out = new Map<string, Pin>()
  for (const x of v) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    if (!text(o.sessionId) || out.has(o.sessionId)) continue
    out.set(o.sessionId, {
      sessionId: o.sessionId,
      agent: text(o.agent) ? o.agent : null,
      title: text(o.title) ? o.title : '',
      workspaceId: text(o.workspaceId) ? o.workspaceId : null,
      workspaceName: text(o.workspaceName) ? o.workspaceName : '',
      ...(text(o.project) ? { project: o.project } : {}),
      ...(o.bot === true ? { bot: true as const } : {}),
      ...(o.chat === true ? { chat: true as const } : {})
    })
  }
  return [...out.values()].slice(0, MAX_PINS)
}

/** 그 줄의 세션을 꽂을 때 저장할 것. was: 이미 꽂혀 있으면 그 값 (줄에 아직 없는 이름은 앞서 알던 것을 둔다) */
export function pinOf(row: Row, sessionId: string, was?: Pin): Pin {
  const project = row.bot ? undefined : row.project?.trim() || was?.project
  return {
    sessionId,
    agent: row.agent ?? was?.agent ?? null,
    title: row.title.trim() || was?.title || '',
    workspaceId: row.workspaceId ?? was?.workspaceId ?? null,
    workspaceName: row.workspaceName || was?.workspaceName || '',
    ...(project ? { project } : {}),
    ...(row.bot ? { bot: true as const } : {}),
    ...(row.chat ? { chat: true as const } : {})
  }
}

/** 꽂는다. at 이 없으면 맨 뒤, 있으면 그 자리에 (되돌리기). 이미 있으면 받은 배열 그대로 */
export function addPin<P extends { sessionId: string }>(pins: readonly P[], pin: P, at?: number): readonly P[] {
  if (pins.some((p) => p.sessionId === pin.sessionId)) return pins
  const i = at === undefined || !Number.isInteger(at) || at < 0 ? pins.length : Math.min(at, pins.length)
  return [...pins.slice(0, i), pin, ...pins.slice(i)]
}

/** 뺀다. 없으면 받은 배열 그대로 */
export function removePin<P extends { sessionId: string }>(pins: readonly P[], sessionId: string): readonly P[] {
  return pins.some((p) => p.sessionId === sessionId) ? pins.filter((p) => p.sessionId !== sessionId) : pins
}

/** 패널이 바꿨지만 워커의 답이 아직 오지 않은 것. pin 이 있으면 꽂기, null 이면 빼기 */
export type PinChange = { pin: PinView | null; at?: number }
/** 워커가 준 책갈피에 답을 기다리는 변경을 얹는다 (그 사이 온 옛 목록이 방금 누른 것을 되돌려 보이지 않게) */
export function withChanges(pins: readonly PinView[], changes: ReadonlyMap<string, PinChange>): readonly PinView[] {
  let out = pins
  for (const [sessionId, c] of changes) out = c.pin ? addPin(out, c.pin, c.at) : removePin(out, sessionId)
  return out
}

/** 줄마다 리본을 단 것인지 표시한다 (같은 세션이 두 탭에 있으면 둘 다) */
export function markRows(rows: readonly Row[], pins: readonly PinView[] | null | undefined): Row[] {
  const on = new Set(pins?.map((p) => p.sessionId))
  return rows.map((r) => {
    const { pinned: _p, ...rest } = r
    return r.sessionId && on.has(r.sessionId) ? { ...rest, pinned: true } : rest
  })
}

/** 책갈피 칸이 맡은 줄의 key 들 (폴더와 폴더 개수에서 뺄 것). 같은 세션이 두 탭에 있으면 한 줄만 맡고 나머지는 폴더에 남는다 */
export const pinnedKeys = (pins: readonly PinView[] | null | undefined): Set<string> =>
  new Set((pins ?? []).flatMap((p) => (p.key === undefined ? [] : [p.key])))

/** 책갈피를 꽂고 빼는 키(B)인가. 한글 입력기처럼 알파벳이 아닌 글자가 오면 자판의 자리로 본다 */
export function isPinKey(e: { key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; repeat: boolean }): boolean {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return false
  return /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() === 'b' : e.code === 'KeyB'
}
