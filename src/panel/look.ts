// 목록이 보이는 모양의 설정: 순서, 캐릭터 크기, 보고 있는 곳의 색, 목록 모양과 접힌 묶음.
// 값마다 읽기(load)·화면에 쓰기(use)·저장(save)이 있다. 저장은 화면을 먼저 바꾼 다음에 한다
import { compactList, DEFAULT_VIEW, parseSize, parseView, pickValue, SIZE_KEY, sizeVars, VIEW_COLORS, VIEW_KEY, viewCss, type Size, type View } from '../custom'
import { foldMemory, FOLDS_KEY, latestRead, LAYOUT_KEY, parseFolds, parseLayout, type Folds, type ListLayout } from '../groups'
import { DEFAULT_ORDER, ORDER_KEY, parseOrder, type Kind } from '../sessions'
import './dom' // 본 스타일을 먼저 넣는다 (viewStyle 은 그 뒤)
import { render } from './redraw'

// ── 순서 ──────────────────────────────────────────────

/** 분류 순서 (사용자가 ⚙ 에서 바꿈) */
export let order: Kind[] = [...DEFAULT_ORDER]

export async function loadOrder(): Promise<void> {
  order = parseOrder(await orca.storage.get(ORDER_KEY).catch(() => null))
  render()
}

/** 순서를 바꾸고 저장한다. 화면은 먼저 바꾼다 */
export async function saveOrder(next: Kind[]): Promise<void> {
  order = next
  render()
  await orca.storage.set(ORDER_KEY, next).catch(() => {})
}

// ── 캐릭터 크기 ──────────────────────────────────────────────

/** 칩의 캐릭터 크기 (사용자가 ⚙ 에서 고름). 저장소를 읽기 전에도 지난번 크기로 그리도록 localStorage 에도 둔다 */
const SIZE_LOCAL_KEY = 'looknmedam.size'
export let size: Size = 'normal'
try {
  size = parseSize(localStorage.getItem(SIZE_LOCAL_KEY))
} catch {}
const applySize = () => {
  for (const [name, value] of Object.entries(sizeVars(size))) document.documentElement.style.setProperty(name, value)
  document.documentElement.classList.toggle('compact', compactList(size))
}
applySize()

function useSize(v: unknown): void {
  size = parseSize(v)
  applySize()
  try {
    localStorage.setItem(SIZE_LOCAL_KEY, size)
  } catch {}
  render()
}

export async function loadSize(): Promise<void> {
  let saved: unknown
  try {
    saved = await orca.storage.get(SIZE_KEY)
  } catch {
    return // 저장소를 못 읽으면 지금 크기를 그대로 둔다 (보통으로 되돌리지 않는다)
  }
  useSize(saved)
}

/** 크기를 바꾸고 저장한다. 화면은 먼저 바꾼다 */
export async function saveSize(next: Size): Promise<void> {
  useSize(next)
  await orca.storage.set(SIZE_KEY, next).catch(() => {})
}

// ── 보고 있는 곳의 색 ──────────────────────────────────────────────

/** 보고 있는 워크스페이스 색 (#7, 사용자가 ⚙ 에서 고름). 크기처럼 저장소를 읽기 전에도 지난번 색으로 그리도록 localStorage 에도 둔다.
 *  테마별 규칙(viewCss)을 본 스타일 뒤의 <style> 에 넣는다 → Orca 테마를 바꾸면 CSS 가 바로 따른다 */
const VIEW_LOCAL_KEY = 'looknmedam.view'
export let view: View = { ...DEFAULT_VIEW }
try {
  view = parseView(JSON.parse(localStorage.getItem(VIEW_LOCAL_KEY) ?? 'null'))
} catch {}
const viewStyle = document.createElement('style')
viewStyle.id = 'viewStyle'
const applyView = (v: View = view) => {
  viewStyle.textContent = viewCss(v)
}
applyView()
document.head.append(viewStyle) // 본 스타일 뒤 (같은 우선순위면 뒤가 이긴다)
/** 이 패널이 색을 바꿀 때마다 늘린다. 그 전에 시작한 저장소 읽기(loadView)는 끝나도 버린다 */
let viewGen = 0
/** 직접 고르기 창에서 색을 끄다가 멈추면 저장하는 타이머 */
let viewSaveTimer: ReturnType<typeof setTimeout> | undefined
const VIEW_SAVE_MS = 600

/** 색을 화면에 적용한다. 설정 화면은 다시 그리지 않고 눌림 표시만 바꾼다:
 *  다시 그리면 색 고르기 칸이 새로 만들어져, 열려 있던 고르기 창(macOS 는 떠 있는 창)이 닫히고 고르던 색을 잃는다 */
function useView(v: unknown): void {
  view = parseView(v)
  applyView()
  try {
    localStorage.setItem(VIEW_LOCAL_KEY, JSON.stringify(view))
  } catch {}
  markView()
}

/** 설정 화면의 색·진하기 눌림, 직접 고르기 표시와 값을 지금 색에 맞춘다 (설정 화면이 닫혀 있으면 할 일 없음) */
function markView(): void {
  for (const b of document.querySelectorAll<HTMLElement>('[data-view-color]')) b.setAttribute('aria-pressed', String(b.dataset.viewColor === view.color))
  for (const b of document.querySelectorAll<HTMLElement>('[data-view-strength]')) b.setAttribute('aria-pressed', String(b.dataset.viewStrength === view.strength))
  document.querySelector('.vsw-own')?.classList.toggle('on', !(VIEW_COLORS as readonly string[]).includes(view.color))
  const pick = document.getElementById('viewPick') as HTMLInputElement | null
  const want = pickValue(view)
  if (pick && pick.value !== want && document.activeElement !== pick) pick.value = want
}

export async function loadView(): Promise<void> {
  const gen = viewGen
  let saved: unknown
  try {
    saved = await orca.storage.get(VIEW_KEY)
  } catch {
    return // 저장소를 못 읽으면 지금 색을 그대로 둔다
  }
  if (gen !== viewGen) return // 읽는 사이에 이 패널이 색을 바꿨다 (그 저장이 다시 알려 온다)
  useView(saved)
}

/** 색을 바꾸고 저장한다. 화면은 먼저 바꾼다 */
export async function saveView(next: View): Promise<void> {
  clearTimeout(viewSaveTimer)
  viewGen++
  useView(next)
  await orca.storage.set(VIEW_KEY, view).catch(() => {})
}

// 직접 고르기 (#viewPick): 색을 끄는 동안(input)은 화면에 바로 보이고, 멈추거나(VIEW_SAVE_MS) 고르기를 마치면(change) 저장한다.
// macOS 의 고르기 창은 떠 있어서 닫지 않고 진하기·← 를 누를 수 있다. 그때도 고르던 색이 남게 지금 색(view)에 바로 넣는다
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.id !== 'viewPick') return
  viewGen++
  useView({ color: el.value, strength: view.strength })
  clearTimeout(viewSaveTimer)
  viewSaveTimer = setTimeout(() => void saveView(view), VIEW_SAVE_MS)
})
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.id === 'viewPick') void saveView(parseView({ color: el.value, strength: view.strength }))
})

// ── 목록 모양·접힌 묶음 ──────────────────────────────────────────────

/** 목록 모양 (사용자가 ⚙ 에서 고름)과 직접 접거나 펼친 묶음. 크기처럼 저장소를 읽기 전에도 지난번 모양으로 그리도록 localStorage 에도 둔다 */
const LAYOUT_LOCAL_KEY = 'looknmedam.layout'
const FOLDS_LOCAL_KEY = 'looknmedam.folds'
export let layout: ListLayout = 'groups'
/** 지난번 목록 모양을 아는가 (모르면 저장소를 읽을 때까지 기다렸다 그린다) */
export let layoutKnown = false
export let folds: Folds = {}
try {
  const known = localStorage.getItem(LAYOUT_LOCAL_KEY)
  layout = parseLayout(known)
  layoutKnown = known !== null
  folds = parseFolds(JSON.parse(localStorage.getItem(FOLDS_LOCAL_KEY) ?? 'null'))
} catch {}

function useLayout(v: unknown): void {
  layout = parseLayout(v)
  try {
    localStorage.setItem(LAYOUT_LOCAL_KEY, layout)
  } catch {}
  render()
}

export const layoutReads = latestRead(() => orca.storage.get(LAYOUT_KEY), useLayout)

/** 목록 모양을 바꾸고 저장한다. 화면은 먼저 바꾼다 */
export async function saveLayout(next: ListLayout): Promise<void> {
  layoutReads.drop()
  useLayout(next)
  await orca.storage.set(LAYOUT_KEY, next).catch(() => {})
}

function useFolds(next: Folds): void {
  folds = next
  try {
    localStorage.setItem(FOLDS_LOCAL_KEY, JSON.stringify(parseFolds(folds)))
  } catch {}
  render()
}

/** 저장은 워커에 맡긴다 (지운 워크스페이스 정리와 겹쳐도 서로 덮지 않게) */
export const foldMem = foldMemory({
  read: () => orca.storage.get(FOLDS_KEY),
  save: (changes) => orca.plugin.request('groups.fold', { folds: changes }),
  use: useFolds
})
