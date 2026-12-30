// 내 그림 칸: 칸마다 그림을 고르거나 끌어 놓아 넣고 빼기, 진행·오류 안내
import { DAM, type Art } from '../characters'
import { artOf, folderArtOf, keepsWhole, keyOf, parseCustom, PICTURE_SLOTS, readSlots, slotJobs, type CustomArt, type PictureSlot } from '../custom'
import { fileSizeText } from '../gif'
import { latestRead } from '../groups'
import { $, m } from './dom'
import { shrink } from './pictures'
import { render } from './redraw'

/** 사용자가 올린 그림 (없으면 담이) */
export let custom: CustomArt | null = null
export let art: Art = DAM
/** 묶음 머리 줄의 폴더에 넣을 그림 (폴더 속 그림 → 내 캐릭터 → 담이 얼굴) */
export let folder: Art = folderArtOf(null)

function useCustom(v: unknown): void {
  custom = parseCustom(v)
  art = artOf(custom)
  folder = folderArtOf(custom)
  render()
}

/** 일곱 칸을 다시 읽는다. 읽기가 겹치면 마지막에 시작한 것만 쓴다: 늦게 온 옛 응답이 방금 뺀 그림을 되살리지 않게.
 *  약속은 유효한(마지막) 읽기가 끝날 때 끝난다 (저장·빼기 뒤에 기다리는 쪽은 화면이 새 값으로 바뀐 뒤에 이어 간다) */
const customReads = latestRead(() => readSlots((key) => orca.storage.get(key)), useCustom)
export const loadCustom = (): Promise<void> => customReads.run()

/** 칸마다 지금 알릴 말. busy 는 진행 중이라는 안내, 아니면 오류. 한 칸의 일이 다른 칸의 말을 지우지 않는다 */
export const slotNotes = new Map<PictureSlot, { text: string; busy: boolean }>()
export function showNotes(): void {
  for (const [id, busy] of [['charBusy', true], ['charErr', false]] as const) {
    const el = document.getElementById(id)
    const text = [...new Set([...slotNotes.values()].filter((n) => n.busy === busy).map((n) => n.text))].join('\n')
    if (el && el.textContent !== text) el.textContent = text
  }
}
function note(slot: PictureSlot, text: string | null, busy = false): void {
  if (text) slotNotes.set(slot, { text, busy })
  else slotNotes.delete(slot)
  showNotes()
}

/** 칸 하나만 바꾼다 (url 이 null 이면 뺀다). 칸마다 키가 달라 연달아 바꿔도 서로 덮지 않는다.
 *  after 는 저장한 뒤 남길 말, failed 는 저장하지 못했을 때의 말 */
async function saveSlot(slot: PictureSlot, url: string | null, job: number, failed: string, after: string | null = null): Promise<void> {
  let text = after
  try {
    if (url) await orca.storage.set(keyOf(slot), url)
    else await orca.storage.delete(keyOf(slot))
  } catch (e) {
    console.warn('looknmedam: could not save picture', e)
    text = failed
  }
  // 알릴 말이 없으면 진행 안내만 지운다: 그 사이 거절된 다른 파일의 말은 남긴다
  if (jobs.isLast(slot, job) && (text || slotNotes.get(slot)?.busy)) note(slot, text)
  await loadCustom()
}

/** 담이로 되돌리기: 여섯 칸과 폴더 속 그림을 모두 지운다 */
export async function resetDam(): Promise<void> {
  for (const s of PICTURE_SLOTS) {
    jobs.take(s, jobs.next())
    note(s, null)
  }
  await Promise.all(PICTURE_SLOTS.map((s) => orca.storage.delete(keyOf(s)).catch(() => {})))
  await loadCustom()
}

/** 읽는 그림 파일의 크기 한도 */
const MAX_FILE_BYTES = 20 * 1024 * 1024

/** GIF 를 줄이는 동안 같은 칸에 다른 그림을 고르거나 뺐으면 나중에 시킨 쪽만 남긴다 */
const jobs = slotJobs()

async function putPicture(slot: PictureSlot, file: File | undefined): Promise<void> {
  if (!file) return
  const job = jobs.next()
  const size = fileSizeText(file.size)
  if (file.size > MAX_FILE_BYTES) return note(slot, m.charTooBig(size, fileSizeText(MAX_FILE_BYTES)))
  let got: { url: string; still: boolean } | null
  try {
    got = await shrink(file, keepsWhole(slot), {
      opened: () => {
        if (!jobs.take(slot, job)) return false
        note(slot, null) // 앞서 남은 말
        return true
      },
      slow: () => note(slot, m.gifShrinking(size), true),
      stopped: () => !jobs.isLast(slot, job)
    })
  } catch {
    if (!jobs.isOlder(slot, job)) note(slot, m.charError)
    return
  }
  if (!got || !jobs.isLast(slot, job)) return
  // 저장은 됐지만 움직이지 않으면 그것을 알린다
  await saveSlot(slot, got.url, job, m.charSaveError(size), got.still ? m.gifStill(size) : null)
}

let pickSlot: PictureSlot = 'all'
const fileInput = $('file') as HTMLInputElement
fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0]
  fileInput.value = ''
  void putPicture(pickSlot, f)
})

/** 그 칸에 넣을 파일을 고르는 창을 연다 */
export function pickFile(slot: PictureSlot): void {
  pickSlot = slot
  fileInput.click()
}
/** 칸의 그림을 뺀다 */
export function clearSlot(slot: PictureSlot): Promise<void> {
  const job = jobs.next()
  jobs.take(slot, job)
  note(slot, null)
  return saveSlot(slot, null, job, m.charClearError)
}

const slotOf = (el: EventTarget | null) => (el as HTMLElement | null)?.closest?.<HTMLElement>('[data-slot]') ?? null
$('set').addEventListener('dragover', (ev) => {
  const s = slotOf(ev.target)
  if (!s) return
  ev.preventDefault()
  s.classList.add('drag')
})
$('set').addEventListener('dragleave', (ev) => {
  const s = slotOf(ev.target)
  if (s && !s.contains(ev.relatedTarget as Node | null)) s.classList.remove('drag')
})
// 칸 밖에 놓은 파일로 패널이 그 파일을 열어 버리지 않게
const isFileDrag = (ev: DragEvent) => !!ev.dataTransfer?.types?.includes('Files')
document.addEventListener('dragover', (ev) => { if (isFileDrag(ev)) ev.preventDefault() })
document.addEventListener('drop', (ev) => { if (isFileDrag(ev)) ev.preventDefault() })
$('set').addEventListener('drop', (ev) => {
  const s = slotOf(ev.target)
  if (!s) return
  ev.preventDefault()
  s.classList.remove('drag')
  void putPicture(s.dataset.slot as PictureSlot, ev.dataTransfer?.files?.[0])
})
