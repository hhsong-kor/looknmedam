// 내 그림 테마의 그림: 읽기, 넣기(줄여서 나눠 저장), 빼기, 진행·오류 안내.
// 그림은 이 컴퓨터의 플러그인 저장소와 이 창의 localStorage 에만 둔다 (워커·문제 신고로 보내지 않는다)
import {
  backdropId, edgeColor, hueOf, inTurn, isMoving, MAX_BACKDROP_CHARS, OWN_WIDTH, parseLocalBackdrop, pictureKind, readBackdrop, removeBackdrop, saveBackdrop, shortName, shrinkTries, tidyBackdrop,
  type Backdrop
} from '../backdrop'
import type { Note } from '../custom'
import { fileSizeText } from '../gif'
import { latestRead } from '../groups'
import { m } from './dom'
import { readLocalJson, writeLocal } from './local'
import { drawOn, MAX_FILE_BYTES, openPicture, readDataUrl } from './pictures'
import { render } from './redraw'

/** 넣어 둔 그림 (없으면 null). 저장소를 읽기 전에도 지난번 그림으로 그리도록 localStorage 에도 둔다 */
const BACKDROP_LOCAL_KEY = 'looknmedam.backdrop'
export let backdrop: Backdrop | null = parseLocalBackdrop(readLocalJson(BACKDROP_LOCAL_KEY))

/** 그림은 <html> 의 --own-pic 변수에 둔다: 테마의 CSS 와 설정 화면의 미리보기가 이 이름으로 부른다 (긴 글자를 CSS 마다 다시 넣지 않는다) */
function showPicture(): void {
  const root = document.documentElement.style
  if (backdrop) root.setProperty('--own-pic', `url("${backdrop.url}")`)
  else root.removeProperty('--own-pic')
}
showPicture()

function useBackdrop(v: unknown): void {
  backdrop = v as Backdrop | null
  showPicture()
  writeLocal(BACKDROP_LOCAL_KEY, JSON.stringify(backdrop))
  render()
}

/** 저장소에서 다시 읽는다. 조각이 빠졌거나 길이가 맞지 않으면 그림이 없는 것으로 친다 (깨진 그림을 보이지 않는다).
 *  저장소를 읽지 못했으면 보이던 그림을 그대로 둔다 (latestRead).
 *  읽은 김에 주인 없는 조각을 치운다 (겹친 저장이나 쓰다 만 저장이 남긴 것). 그 일은 기다리지 않는다 */
const reads = latestRead(async () => {
  const pic = await readBackdrop(orca.storage)
  void tidyBackdrop(orca.storage)
  return pic
}, useBackdrop)
export const loadBackdrop = (): Promise<void> => reads.run()

/** 내 그림 칸에 지금 알릴 말. busy 는 진행 중이라는 안내, 아니면 오류 */
export let ownNote: Note | null = null
function note(text: string | null, busy = false): void {
  ownNote = text ? { text, busy } : null
  render()
}
/** 설정 화면을 닫을 때: 오류는 지우고 진행 안내는 남긴다 */
export function forgetOwnError(): void {
  if (ownNote && !ownNote.busy) ownNote = null
}

/** 여러 번 고르면 나중에 시킨 것만 남긴다 (넣기와 빼기를 함께 센다) */
let job = 0
/** 그사이 또 시켰는가 (mine: 이 일의 번호). 이 일이 저장소를 이미 바꿨으면(changed) 화면을 저장소에 맞춰 둔다:
 *  나중에 시킨 일이 저장소에 닿기 전에 그칠 수 있다 (읽지 못하는 파일) */
function passed(mine: number, changed: boolean): boolean {
  if (mine === job) return false
  if (changed) void loadBackdrop()
  return true
}
/** 저장소에 쓰는 일(넣기·빼기)은 차례로 한다: 앞서 시킨 것이 끝난 뒤에 다음 것이 쓴다 (겹쳐 쓰면 서로의 조각을 건드린다) */
const turn = inTurn()
/** 색을 뽑을 때 보는 작은 그림의 가로(px) */
const SAMPLE_PX = 48

/** 그림을 가로 sw 로 줄여 그린 canvas (비율 그대로) */
const scaled = (pic: HTMLImageElement, w: number, h: number, sw: number): HTMLCanvasElement =>
  drawOn(sw, Math.max(1, Math.round((sw * h) / w)), (ctx) => ctx.drawImage(pic, 0, 0, ctx.canvas.width, ctx.canvas.height))

/** 그림을 저장 한도에 들어가게 줄인다. 가로가 넉넉하지 않고 이미 한도 안인 그림(작은 무늬)은 다시 만들지 않고 그대로 둔다 */
function fitPicture(pic: HTMLImageElement, source: string, w: number, h: number): { url: string; sw: number } | null {
  if (w <= OWN_WIDTH && source.length <= MAX_BACKDROP_CHARS) return { url: source, sw: w }
  let canvas: HTMLCanvasElement | null = null
  for (const { w: sw, q } of shrinkTries(w, h)) {
    if (canvas?.width !== sw) canvas = scaled(pic, w, h, sw)
    const url = canvas.toDataURL('image/webp', q)
    if (url.length <= MAX_BACKDROP_CHARS) return { url, sw }
  }
  return null
}

/** 고르거나 끌어다 놓은 그림을 넣는다. 넣었으면 그 그림, 넣지 못했으면(알릴 말을 남긴다) null.
 *  PNG·JPG·WebP 만 받고(파일 내용으로 본다) 움직이는 그림은 받지 않는다 */
export async function putBackdrop(file: File | undefined): Promise<Backdrop | null> {
  if (!file) return null
  const mine = ++job
  const size = fileSizeText(file.size)
  const fail = (text: string): null => {
    if (mine === job) note(text)
    return null
  }
  if (file.size > MAX_FILE_BYTES) return fail(m.ownTooBig(size, fileSizeText(MAX_FILE_BYTES)))
  note(m.ownSaving, true)
  let made: Backdrop | null = null
  try {
    const kind = pictureKind(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
    if (!kind) return fail(m.ownError)
    if (isMoving(new Uint8Array(await file.arrayBuffer()))) return fail(m.ownMoving)
    // file.type 은 확장자로 정해져 틀릴 수 있다 → 내용으로 본 형식을 적는다
    const read = await readDataUrl(file)
    const source = `data:image/${kind};base64,${read.slice(read.indexOf(',') + 1)}`
    const pic = await openPicture(source)
    const [w, h] = [pic.naturalWidth, pic.naturalHeight]
    const fit = w > 0 && h > 0 ? fitPicture(pic, source, w, h) : null
    if (!fit) return fail(m.ownError)
    const sample = scaled(pic, w, h, Math.min(w, SAMPLE_PX))
    const px = (sample.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, sample.width, sample.height).data
    made = { ...fit, w, h, edge: edgeColor(px.subarray((sample.height - 1) * sample.width * 4)), hue: hueOf(px), name: shortName(file.name) }
  } catch (e) {
    console.warn('looknmedam: could not read the picture', e)
    return fail(m.ownError)
  }
  if (mine !== job) return null
  const pic = made
  // 차례를 기다리는 사이에 또 시켰으면 이 그림은 쓰지 않는다 (나중에 시킨 것이 쓴다)
  const saved = await turn(async () => mine === job && (await saveBackdrop(orca.storage, pic, backdropId())))
  if (passed(mine, saved)) return null
  if (!saved) return fail(m.charSaveError(size))
  ownNote = null
  useBackdrop(pic)
  // 저장소에 지금 있는 것으로 맞춘다: 쓰는 사이에 다른 패널이 넣거나 뺐으면 목록을 마지막에 바꾼 쪽이 남아 있다
  await loadBackdrop()
  return pic
}

/** 그림을 뺀다. 뺐으면 true */
export async function clearBackdrop(): Promise<boolean> {
  const mine = ++job
  note(null)
  const gone = await turn(async () => mine === job && (await removeBackdrop(orca.storage)))
  if (passed(mine, gone)) return false // 나중에 시킨 것이 정한다
  if (!gone) {
    note(m.charClearError)
    return false
  }
  useBackdrop(null)
  await loadBackdrop() // 넣을 때와 같다: 저장소에 지금 있는 것으로 맞춘다
  return true
}
