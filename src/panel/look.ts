// 목록이 보이는 모양의 설정: 순서, 캐릭터 크기, 테마, 보고 있는 곳의 색, 목록 모양과 접힌 묶음.
// 값마다 화면에 쓰는 일(use)이 있고, 읽기(load)와 저장(save)은 storedSetting 이 맡는다. 설정을 하나 더 두려면 같은 모양으로 더한다
import { compactList, parseSize, parseView, pickColor, pickValue, SIZE_KEY, sizeVars, swatchOf, VIEW_COLORS, VIEW_KEY, viewCss, type Size, type View } from '../custom'
import { foldMemory, FOLDS_KEY, LAYOUT_KEY, parseFolds, parseLayout, type Folds, type ListLayout } from '../groups'
import { DEFAULT_ORDER, ORDER_KEY, parseOrder, type Kind } from '../sessions'
import { lookOf, NO_THEME, parsePick, shownTheme, THEME_KEY, type Look, type Pick } from '../themes'
import { backdrop } from './backdrop'
import './dom' // 본 스타일을 먼저 넣는다 (themeStyle·viewStyle 은 그 뒤)
import { readLocal, readLocalJson, writeLocal } from './local'
import { render } from './redraw'
import { storedSetting } from './setting'

// ── 순서 ──────────────────────────────────────────────

/** 분류 순서 (사용자가 ⚙ 에서 바꿈) */
export let order: Kind[] = [...DEFAULT_ORDER]

function useOrder(v: unknown): void {
  order = parseOrder(v)
  render()
}

export const { load: loadOrder, save: saveOrder } = storedSetting<Kind[]>(ORDER_KEY, useOrder)

// ── 캐릭터 크기 ──────────────────────────────────────────────

/** 칩의 캐릭터 크기 (사용자가 ⚙ 에서 고름). 저장소를 읽기 전에도 지난번 크기로 그리도록 localStorage 에도 둔다 */
const SIZE_LOCAL_KEY = 'looknmedam.size'
export let size: Size = parseSize(readLocal(SIZE_LOCAL_KEY))
const applySize = () => {
  for (const [name, value] of Object.entries(sizeVars(size))) document.documentElement.style.setProperty(name, value)
  document.documentElement.classList.toggle('compact', compactList(size))
}
applySize()

function useSize(v: unknown): void {
  size = parseSize(v)
  applySize()
  writeLocal(SIZE_LOCAL_KEY, size)
  render()
}

export const { load: loadSize, save: saveSize } = storedSetting<Size>(SIZE_KEY, useSize)

// ── 테마 ──────────────────────────────────────────────

/** 고른 테마와 그 설정 (사용자가 ⚙ 에서 고름). 크기처럼 저장소를 읽기 전에도 지난번 테마로 그리도록 localStorage 에도 둔다 */
const THEME_LOCAL_KEY = 'looknmedam.theme'
export let pick: Pick = parsePick(readLocalJson(THEME_LOCAL_KEY))
/** 지금 화면의 모습: 고른 테마·오늘의 달·넣어 둔 그림으로 정한다. 기본 테마는 아무것도 넣지 않는다 */
export let look: Look = lookOf(NO_THEME, pick, null)
const themeStyle = document.createElement('style')
themeStyle.id = 'themeStyle'

/** 화면의 모습을 다시 정해 그 CSS 를 넣는다. 모습이 바뀌었으면 true (글자 폭이 달라질 수 있어 탭을 다시 잰다).
 *  그릴 때마다 부른다: 열어 둔 채 달이 바뀌어도 다음에 그릴 때 그 계절의 테마가 된다 (타이머를 두지 않는다).
 *  테마의 CSS 는 본 스타일과 viewStyle 사이에 두고, 기본 테마일 때는 <style> 도 두지 않는다 */
export function applyLook(): boolean {
  const next = lookOf(shownTheme(pick, new Date().getMonth(), !!backdrop), pick, backdrop)
  const changed = next.css !== look.css
  look = next
  if (!changed) return false
  themeStyle.textContent = look.css
  const after = document.getElementById('viewStyle')
  if (!look.css) themeStyle.remove()
  else if (after) after.before(themeStyle)
  else document.head.append(themeStyle)
  if (after) applyView() // 테마의 칩 색 위에서 글자 대비를 다시 맞춘다 (처음에는 아래에서 viewStyle 을 만들며 한다)
  return true
}
applyLook()

function usePick(v: unknown): void {
  pick = parsePick(v)
  writeLocal(THEME_LOCAL_KEY, JSON.stringify(pick))
  render()
}

export const { load: loadTheme, save: saveTheme } = storedSetting<Pick>(THEME_KEY, usePick)

// ── 보고 있는 곳의 색 ──────────────────────────────────────────────

/** 보고 있는 워크스페이스 색 (#7, 사용자가 ⚙ 에서 고름). 크기처럼 저장소를 읽기 전에도 지난번 색으로 그리도록 localStorage 에도 둔다.
 *  테마별 규칙(viewCss)을 본 스타일 뒤의 <style> 에 넣는다 → Orca 테마를 바꾸면 CSS 가 바로 따른다.
 *  색을 한 번도 고르지 않았으면 테마의 색을 쓰고, 글자 대비는 테마의 칩 색으로 맞춘다 (look.view) */
const VIEW_LOCAL_KEY = 'looknmedam.view'
export let view: View = parseView(readLocalJson(VIEW_LOCAL_KEY))
const viewStyle = document.createElement('style')
viewStyle.id = 'viewStyle'
function applyView(): void {
  viewStyle.textContent = viewCss(view, look.view)
}
applyView()
document.head.append(viewStyle) // 본 스타일 뒤 (같은 우선순위면 뒤가 이긴다)
/** 직접 고르기 창에서 색을 끄다가 멈추면 저장하는 타이머 */
let viewSaveTimer: ReturnType<typeof setTimeout> | undefined
const VIEW_SAVE_MS = 600

/** 색을 화면에 적용한다. 설정 화면은 다시 그리지 않고 눌림 표시만 바꾼다:
 *  다시 그리면 색 고르기 칸이 새로 만들어져, 열려 있던 고르기 창(macOS 는 떠 있는 창)이 닫히고 고르던 색을 잃는다 */
function useView(v: unknown): void {
  view = parseView(v)
  applyView()
  writeLocal(VIEW_LOCAL_KEY, JSON.stringify(view))
  markView()
}

/** 설정 화면의 색·진하기 눌림, 직접 고르기 표시와 값을 지금 색에 맞춘다 (설정 화면이 닫혀 있으면 할 일 없음) */
function markView(): void {
  const on = swatchOf(view, look.view)
  for (const b of document.querySelectorAll<HTMLElement>('[data-view-color]')) b.setAttribute('aria-pressed', String(b.dataset.viewColor === on))
  for (const b of document.querySelectorAll<HTMLElement>('[data-view-strength]')) b.setAttribute('aria-pressed', String(b.dataset.viewStrength === view.strength))
  document.querySelector('.vsw-own')?.classList.toggle('on', !(VIEW_COLORS as readonly string[]).includes(view.color))
  const pick = document.getElementById('viewPick') as HTMLInputElement | null
  const want = pickValue(view)
  if (pick && pick.value !== want && document.activeElement !== pick) pick.value = want
}

const viewSetting = storedSetting<View>(VIEW_KEY, useView)
export const loadView = viewSetting.load
export function saveView(next: View): Promise<void> {
  clearTimeout(viewSaveTimer)
  return viewSetting.save(next)
}

// 직접 고르기 (#viewPick): 색을 끄는 동안(input)은 화면에 바로 보이고, 멈추거나(VIEW_SAVE_MS) 고르기를 마치면(change) 저장한다.
// macOS 의 고르기 창은 떠 있어서 닫지 않고 진하기·← 를 누를 수 있다. 그때도 고르던 색이 남게 지금 색(view)에 바로 넣는다
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.id !== 'viewPick') return
  viewSetting.reads.drop()
  useView(pickColor(view, el.value))
  clearTimeout(viewSaveTimer)
  viewSaveTimer = setTimeout(() => void saveView(view), VIEW_SAVE_MS)
})
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.id === 'viewPick') void saveView(pickColor(view, el.value))
})

// ── 목록 모양·접힌 묶음 ──────────────────────────────────────────────

/** 목록 모양 (사용자가 ⚙ 에서 고름)과 직접 접거나 펼친 묶음. 크기처럼 저장소를 읽기 전에도 지난번 모양으로 그리도록 localStorage 에도 둔다 */
const LAYOUT_LOCAL_KEY = 'looknmedam.layout'
const FOLDS_LOCAL_KEY = 'looknmedam.folds'
const lastLayout = readLocal(LAYOUT_LOCAL_KEY)
export let layout: ListLayout = parseLayout(lastLayout)
/** 지난번 목록 모양을 아는가 (모르면 저장소를 읽을 때까지 기다렸다 그린다) */
export const layoutKnown = lastLayout !== null
export let folds: Folds = parseFolds(readLocalJson(FOLDS_LOCAL_KEY))

function useLayout(v: unknown): void {
  layout = parseLayout(v)
  writeLocal(LAYOUT_LOCAL_KEY, layout)
  render()
}

export const { reads: layoutReads, save: saveLayout } = storedSetting<ListLayout>(LAYOUT_KEY, useLayout)

function useFolds(next: Folds): void {
  folds = next
  writeLocal(FOLDS_LOCAL_KEY, JSON.stringify(parseFolds(folds)))
  render()
}

/** 저장은 워커에 맡긴다 (지운 워크스페이스 정리와 겹쳐도 서로 덮지 않게) */
export const foldMem = foldMemory({
  read: () => orca.storage.get(FOLDS_KEY),
  save: (changes) => orca.plugin.request('groups.fold', { folds: changes }),
  use: useFolds
})
