// 세션 칩과 닫은 세션의 누름: 열기, 확인함·× 먼저 바꾸기, 이어 열기, 업데이트 소식, 의견 보내기
import { ISSUE_NEW_URL, issueUrl, osOf } from '../report'
import { countByCategory } from '../sessions'
import { releaseUrl } from '../update'
import { $, lang } from './dom'
import { focusTab } from './list'
import { load, render } from './redraw'
import { state } from './state'

/** 이 패널에서 닫은 버전: 닫기 전에 만들어진 목록이 늦게 와도 다시 띄우지 않는다 */
export let dismissedUpdate: string | undefined

/** 업데이트 소식 줄을 닫는다 (새로워진 점이면 그 버전의 릴리스 노트를 먼저 연다). 화면에서 먼저 빼고 워커에 알린다.
 *  줄 안에 키보드 초점이 있었으면 탭 줄로 옮긴다 (버튼이 사라져 초점을 잃지 않게) */
export function dismissUpdate(openNotes: boolean): void {
  const version = state.update
  if (!version) return
  const hadFocus = $('upd').contains(document.activeElement)
  if (openNotes) void orca.shell?.openExternal(releaseUrl(version)).catch(() => {})
  dismissedUpdate = version
  state.update = undefined
  render()
  if (hadFocus) focusTab()
  void orca.plugin.request('update.dismiss').catch(() => {
    dismissedUpdate = undefined // 닫지 못했다 → 워커가 아는 대로 다시 그린다
    void load()
  })
}

/** 의견·문제 보내기: 진단 정보(개수·버전)를 붙인 GitHub 새 이슈 화면을 기본 브라우저로 연다 */
export async function report(): Promise<void> {
  try {
    const diag = await orca.plugin.request('report.diagnostics')
    await orca.shell?.openExternal(issueUrl(diag, { os: osOf(navigator.userAgent), lang }))
  } catch {
    // 진단 정보를 못 받아도 빈 양식이라도 연다
    await orca.shell?.openExternal(ISSUE_NEW_URL).catch(() => {})
  }
}

/** 워커 응답을 기다리지 않고 화면부터 바꾼다 (워커가 보내는 다음 목록이 최종 상태) */
export function optimistic(key: string, change: 'seen' | 'hide'): void {
  const row = state.rows.find((r) => r.key === key)
  if (!row || row.state !== 'done') return
  if (change === 'hide') state.rows = state.rows.filter((r) => r.key !== key)
  else if (!row.dismissed) state.rows = state.rows.map((r) => (r.key === key ? { ...r, dismissed: true } : r))
  else return
  state.counts = countByCategory(state.rows)
  render()
}

/** 칩을 누르면 바로 눌림 표시 → 이동. 이동이 안 되면 목록을 다시 받아 원래대로 */
export async function openSession(key: string): Promise<void> {
  optimistic(key, 'seen')
  const chip = () => document.querySelector<HTMLElement>(`[data-open="${CSS.escape(key)}"]`)
  chip()?.classList.add('opening')
  try {
    const { opened } = await orca.plugin.request('session.open', { key })
    if (!opened) void load()
  } catch {
    void load()
  } finally {
    chip()?.classList.remove('opening')
  }
}

/** 지금 다시 여는 세션, 열지 못한 세션들 */
export let reopening: string | null = null
export const reopenFailed = new Set<string>()

/** 최근에 닫은 세션을 새 탭에서 이어 연다. 여는 동안 그 줄을 흐리게, 못 열면 그 줄에 안내를 남긴다 */
export async function reopen(sessionId: string): Promise<void> {
  if (reopening) return // 한 번에 하나만
  reopening = sessionId
  reopenFailed.delete(sessionId)
  render()
  let ok = false
  try {
    ok = (await orca.plugin.request('closed.reopen', { sessionId })).ok
  } catch {}
  reopening = null
  if (ok) {
    state.closed = state.closed?.filter((c) => c.sessionId !== sessionId) // 워커가 보내는 다음 목록에서도 빠져 있다
    render() // 포커스는 옮기지 않는다: Orca 가 새 탭으로 옮겨 둔 키보드 포커스를 패널로 빼앗지 않게
    return
  }
  reopenFailed.add(sessionId)
  render()
  // 여는 동안 버튼이 막혀 키보드 포커스가 빠졌으면 그 줄의 버튼으로 돌려놓는다
  if (!document.activeElement || document.activeElement === document.body) {
    document.querySelector<HTMLElement>(`[data-reopen="${CSS.escape(sessionId)}"]`)?.focus({ preventScroll: true })
  }
}
