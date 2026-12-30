// 책갈피를 꽂고 빼고 연다 (규칙은 src/pins.ts), 패널 아래쪽의 짧은 안내
import { MAX_PINS, pinOf, withChanges, type PinChange } from '../pins'
import { $, m } from './dom'
import { listShown } from './list'
import { render } from './redraw'
import { pinChanges, state, usePins } from './state'

let sayTimer: ReturnType<typeof setTimeout> | undefined
/** 패널 아래쪽의 짧은 안내. undo 가 있으면 되돌리기 버튼을 달고 조금 더 오래 둔다. 커서나 초점이 안내 위에 있는 동안은 지우지 않는다 */
export function say(message: string, undo?: () => void): void {
  const box = $('say')
  const line = document.createElement('span')
  line.textContent = message
  box.replaceChildren(line)
  if (undo) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = m.undo
    button.addEventListener('click', () => {
      box.replaceChildren()
      undo()
    })
    box.append(button)
  }
  clearTimeout(sayTimer)
  const ms = undo ? 6_000 : 4_000
  const hide = () => {
    if (box.matches(':hover, :focus-within')) sayTimer = setTimeout(hide, 1_000)
    else box.replaceChildren()
  }
  sayTimer = setTimeout(hide, ms)
}

const stillMotion = matchMedia('(prefers-reduced-motion: reduce)')
/** 목록의 줄마다 지금 높이. 같은 세션은 칩이든 책갈피 줄이든 같은 이름으로 적는다 */
const spots = (): Map<string, { el: Element; top: number }> =>
  new Map([...listShown].map(([key, { el }]) => {
    const open = (el as HTMLElement).dataset.open ?? el.querySelector<HTMLElement>('[data-open]')?.dataset.open
    return [open === undefined ? key : `row:${open}`, { el, top: el.getBoundingClientRect().top }]
  }))
/** 다시 그리면서 자리가 바뀐 줄은 있던 곳에서 새 자리로 미끄러지고, 막 꽂은 리본은 살짝 튕긴다. '동작 줄이기'면 그리기만 한다 */
function renderMoving(popped: string | null): void {
  if (stillMotion.matches) return render()
  const was = spots()
  render()
  for (const [name, { el, top }] of spots()) {
    const from = was.get(name)
    if (from && Math.abs(from.top - top) > 1) el.animate([{ transform: `translateY(${from.top - top}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1)' })
  }
  if (popped === null) return
  for (const bow of document.querySelectorAll(`[data-pin="${CSS.escape(popped)}"] i`)) {
    bow.animate([{ transform: 'scale(.3) rotate(-14deg)' }, { transform: 'scale(1.3) rotate(5deg)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' })
  }
}

/** 책갈피를 꽂거나(pin) 뺀다(null). 화면은 먼저 바꾸고, 저장하지 못하면 되돌리고 알린다 */
async function changePin(sessionId: string, change: PinChange): Promise<void> {
  pinChanges.set(sessionId, change)
  usePins()
  renderMoving(change.pin ? sessionId : null)
  const on = !!change.pin
  const res = await orca.plugin
    .request('pins.set', { sessionId, on, ...(change.at === undefined ? {} : { at: change.at }), ...(change.pin?.key === undefined ? {} : { key: change.pin.key }) })
    .catch(() => ({ ok: false as const, reason: 'storage' as const }))
  // 됐으면 워커가 곧 새 목록을 보낸다. 그 전에 다시 그려도 그대로이게 여기서도 바뀐 것으로 친다
  if (res.ok && state.serverPins) state.serverPins = withChanges(state.serverPins, new Map([[sessionId, change]]))
  if (pinChanges.get(sessionId) !== change) return // 그 사이 또 눌렀다: 나중 것의 답을 기다린다
  pinChanges.delete(sessionId)
  usePins()
  if (res.ok) return render()
  renderMoving(null)
  say(res.reason === 'full' ? m.markFull(MAX_PINS) : on ? m.markFailed : m.unmarkFailed)
}

/** 리본을 눌렀거나 B 키를 눌렀다. from: 누른 칩이나 줄 (같은 세션이 두 탭에 있으면 누른 쪽을 꽂는다) */
export function togglePin(sessionId: string, from?: HTMLElement | null): void {
  if (!state.pins) return say(m.marksUnread)
  const at = state.pins.findIndex((p) => p.sessionId === sessionId)
  const refocus = () => document.querySelector<HTMLElement>(`[data-pin="${CSS.escape(sessionId)}"]`)?.focus({ preventScroll: true })
  if (at >= 0) {
    const pin = state.pins[at]
    const line = document.activeElement?.closest<HTMLElement>('.mk')
    const place = line ? [...document.querySelectorAll('.mk')].indexOf(line) : -1 // 내 차례에 있는 것은 줄이 없어 at 과 다를 수 있다
    void changePin(sessionId, { pin: null })
    // 탭이 닫힌 줄은 빼면 갈 곳이 없다 → 초점을 그 자리에 온 줄(없으면 앞줄), 하나도 없으면 켜진 탭에 둔다
    if (line?.classList.contains('shut')) {
      const left = document.querySelectorAll<HTMLElement>('.mk .mkb')
      ;(left[Math.min(place, left.length - 1)] ?? document.querySelector<HTMLElement>(`#tabs [data-filter="${state.filter}"]`))?.focus({ preventScroll: true })
    }
    return say(m.unmarked, () => {
      void changePin(sessionId, { pin, at })
      refocus()
    })
  }
  const same = state.rows.filter((r) => r.sessionId === sessionId)
  const row = same.find((r) => r.key === from?.dataset.open) ?? same[0]
  if (!row) return
  if (state.pins.length >= MAX_PINS) return say(m.markFull(MAX_PINS))
  void changePin(sessionId, { pin: { ...pinOf(row, sessionId), key: row.key } })
  say(m.marked, () => {
    void changePin(sessionId, { pin: null })
    refocus()
  })
}

/** 지금 이어 여는 책갈피의 세션 */
export let openingPin: string | null = null
/** 줄이 없는 책갈피를 연다 (대화를 이어 열거나 워크스페이스를 연다). 못 열면 알리고 줄은 그대로 둔다 */
export async function openPin(sessionId: string): Promise<void> {
  if (openingPin) return // 한 번에 하나만
  openingPin = sessionId
  render()
  const { ok } = await orca.plugin.request('pins.open', { sessionId }).catch(() => ({ ok: false }))
  openingPin = null
  render()
  if (ok) return
  say(m.markOpenFailed)
  // 여는 동안 버튼이 막혀 키보드 포커스가 빠졌으면 그 줄로 돌려놓는다
  if (!document.activeElement || document.activeElement === document.body) {
    document.querySelector<HTMLElement>(`[data-again="${CSS.escape(sessionId)}"]`)?.focus({ preventScroll: true })
  }
}
