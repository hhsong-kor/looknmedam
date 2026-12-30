// 내 그림 테마 (0.28): 사용자가 넣은 그림 한 장을 패널 배경으로 쓴다 (순수 함수, DOM 을 쓰지 않아 Node 테스트가 된다).
// 그림은 패널이 WebP data URL 로 줄여 플러그인 저장소(storage:own)에 둔다. 요청 하나가 64KiB 까지라 (custom.ts 의 MAX_SAVE_CHARS)
// 여러 키에 나눠 쓴다: 목록(backdrop) 하나와 조각(backdrop.<id>.<번호>)들. 밖으로 보내지 않는다 (문제 신고 주소에도 넣지 않는다).
// 저장소에는 잠금이 없고 여러 패널이 함께 쓴다 → 조각은 주인을 아는 것만 지운다 (sweepParts)
import { hexOf, hslHex, readable, rgbOf, type Rgb } from './color'
import { MAX_SAVE_CHARS, perMode, type ViewLook } from './custom'

/** 놓는 방법: 위에 맞추기 · 꽉 채우기 · 무늬 반복 */
export const FITS = ['top', 'fill', 'tile'] as const
export type Fit = (typeof FITS)[number]
/** 그림 진하기: 옅게(가림막이 짙다) · 보통 · 진하게. 이름은 저장소에 남는 값이다 */
export const VEILS = ['high', 'mid', 'low'] as const
export type Veil = (typeof VEILS)[number]
/** 그림 위에 까는 가림막(패널 바탕색)의 짙기 */
const VEIL: Record<Veil, number> = { high: 0.72, mid: 0.5, low: 0.25 }

/** 줄여 저장하는 가로(px)이자 권장 가로: 가장 넓은 패널(420px)을 2배 화면에 그리는 크기 */
export const OWN_WIDTH = 840
/** 줄인 그림의 세로 한도(px). 아주 긴 그림은 가로를 더 줄인다 */
const MAX_HEIGHT = 4000
/** 더 줄이지 않는 가로(px). 이 크기로도 한도를 넘으면 넣지 못한다 */
const MIN_WIDTH = 64
/** 무늬로 어울리는 그림: 512px 이하의 정사각형에 가까운 그림 */
export const tileFits = (w: number, h: number): boolean => w <= 512 && Math.abs(w / h - 1) < 0.1
/** 꽉 채우기에 어울리는 세로 비율 (세로 ÷ 가로). 이보다 납작하면 긴 패널에서 양옆이 많이 잘린다 */
const TALL = 1.5

// ── 나눠 저장 ──────────────────────────────────────────────

export const BACKDROP_KEY = 'backdrop'
/** 조각 수 한도. 넷이면 240,000자(그림 약 180KB)로, 저장소가 값 하나로 받는 크기(256KiB) 안이다.
 *  저장소 전체의 한도는 Orca 문서에 없어 확인하지 못했다 → 값 하나의 한도를 넘지 않는 양으로 잡았다 */
export const MAX_PARTS = 4
export const MAX_BACKDROP_CHARS = MAX_PARTS * MAX_SAVE_CHARS
export const partKey = (id: string, i: number): string => `${BACKDROP_KEY}.${id}.${i}`
/** 다시 읽어야 하는 키인가. 목록만 본다: 조각은 목록보다 먼저 쓰이고, 목록이 맨 나중에 바뀐다 */
export const isBackdropKey = (key: string): boolean => key === BACKDROP_KEY

/** 넣은 그림: 줄인 그림(url), 원래 크기(w·h), 줄인 가로(sw), 맨 아래 줄의 색(edge), 가장 많은 색조(hue, 도), 파일 이름 */
export type Backdrop = { url: string; w: number; h: number; sw: number; edge: string | null; hue: number | null; name: string }
/** 저장소의 목록: 그림만 빼고 다 있다. 조각을 다 쓴 뒤에 쓴다 */
type Listing = Omit<Backdrop, 'url'> & { id: string; parts: number; chars: number }
/** 플러그인 저장소에서 쓰는 것만 (orca.storage) */
export type Store = { get(key: string): Promise<unknown>; set(key: string, value: never): Promise<unknown>; delete(key: string): Promise<unknown>; keys(): Promise<string[]> }

const DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
const ID = /^[a-z0-9]{1,24}$/
const HEX = /^#[0-9A-Fa-f]{6}$/
/** 1 이상 max 이하의 정수인가 */
const count = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= max
/** 그림의 가로·세로(px)로 받는 범위 */
const MAX_SIDE = 100_000
/** 파일 이름은 여든 자까지 둔다. 넣을 때(패널)와 읽을 때(parseBackdrop) 같은 함수로 자른다: 넣은 직후와 다시 연 뒤에 같은 이름이 보이게 */
export const shortName = (name: string): string => name.slice(0, 80)

/** 그 그림의 조각 키들 */
const partKeys = (list: Pick<Listing, 'id' | 'parts'>): string[] => Array.from({ length: list.parts }, (_, i) => partKey(list.id, i))
/** 목록과 그림을 합친다 (목록에만 있는 id·parts·chars 는 뺀다) */
const withUrl = ({ w, h, sw, edge, hue, name }: Listing, url: string): Backdrop => ({ url, w, h, sw, edge, hue, name })

export function splitParts(url: string, chars = MAX_SAVE_CHARS): string[] {
  const parts: string[] = []
  for (let at = 0; at < url.length; at += chars) parts.push(url.slice(at, at + chars))
  return parts
}

/** 저장소의 목록 검사. 화면과 CSS 에 들어가는 값이라 모양이 맞는 것만 받는다. 색·색조·이름만 틀리면 그것만 없는 것으로 친다 */
export function parseBackdrop(v: unknown): Listing | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const o = v as Record<string, unknown>
  if (typeof o.id !== 'string' || !ID.test(o.id) || !count(o.parts, MAX_PARTS) || !count(o.chars, MAX_BACKDROP_CHARS)) return null
  if (!count(o.w, MAX_SIDE) || !count(o.h, MAX_SIDE) || !count(o.sw, MAX_SIDE)) return null
  return {
    id: o.id, parts: o.parts, chars: o.chars, w: o.w, h: o.h, sw: o.sw,
    edge: typeof o.edge === 'string' && HEX.test(o.edge) ? o.edge : null,
    hue: typeof o.hue === 'number' && o.hue >= 0 && o.hue < 360 ? o.hue : null,
    name: typeof o.name === 'string' ? shortName(o.name) : ''
  }
}

/** 이 창에 기억해 둔 그림(localStorage)의 검사: 저장소에서 읽은 것과 같은 규칙 */
export function parseLocalBackdrop(v: unknown): Backdrop | null {
  const o = v as Record<string, unknown> | null
  const url = typeof o?.url === 'string' ? o.url : ''
  const list = parseBackdrop({ ...o, id: 'local', parts: 1, chars: 1 })
  return list && url.length <= MAX_BACKDROP_CHARS && DATA_URL.test(url) ? withUrl(list, url) : null
}

/** 저장한 그림을 읽는다. 없으면 null. 조각이 빠졌거나 길이가 다르거나 그림이 아니어도 null (깨진 그림을 보이지 않는다).
 *  저장소를 읽지 못하면 던진다: 그림이 없는 것과 다르다 (보이던 그림을 지우지 않게) */
export async function readBackdrop(store: Pick<Store, 'get'>): Promise<Backdrop | null> {
  const list = parseBackdrop(await store.get(BACKDROP_KEY))
  if (!list) return null
  const parts = await Promise.all(partKeys(list).map((key) => store.get(key)))
  if (!parts.every((p): p is string => typeof p === 'string')) return null
  const url = parts.join('')
  return url.length === list.chars && DATA_URL.test(url) ? withUrl(list, url) : null
}

const quiet = (work: Promise<unknown>): Promise<unknown> => work.catch(() => {})

/** 저장 하나의 이름. 앞 아홉 자는 시작한 때(ms, 36진수)라, 조각의 키만 보고도 언제 쓰기 시작한 것인지 안다 */
const STAMP = 9
export const backdropId = (now: number = Date.now(), random: number = Math.random()): string =>
  Math.floor(now).toString(36).padStart(STAMP, '0').slice(-STAMP) + Math.floor(random * 36 ** 6).toString(36)
/** 이 시간(ms) 안에 시작한 저장은 다른 패널이 아직 쓰는 중일 수 있다 (조각 넷과 목록, 요청 다섯이면 끝나는 일이라 넉넉하다) */
export const WRITING_MS = 10 * 60_000
/** 그 이름의 저장이 아직 쓰는 중일 수 있는가. 때를 읽을 수 없는 이름이나 앞날의 때(시계를 뒤로 돌렸다)는 아니다 */
const writing = (id: string, now: number): boolean => Math.abs(now - parseInt(id.slice(0, STAMP), 36)) < WRITING_MS

/** 목록이 가리키지 않는 조각을 지운다. 저장소에 잠금이 없어, 주인을 아는 조각만 지운다:
 *  - replaced: 방금 갈아 끼우거나 뺀 그림. 목록이 다시 가리킬 일이 없다
 *  - mine: 방금 다 쓴 내 그림. 지우기 직전에 다시 읽은 목록이 다른 것을 가리키면(그사이 다른 패널이 넣거나 뺐다) 주인 없는 조각이다
 *  - 그 밖의 조각: 시작한 지 WRITING_MS 가 지난 것만 (쓰다 만 것, 겹친 저장에서 진 쪽). 그 안의 것은 다른 패널이 쓰는 중일 수 있어 둔다
 *  목록을 읽지 못하면 무엇이 보이는 그림인지 모른다 → replaced 만 지운다. 키 목록을 못 읽으면 아는 조각(mine·replaced)만 본다.
 *  지우지 못한 조각은 넘어간다: 목록이 가리키지 않아 화면에 보이지 않고, 다음 저장·읽기의 정리에서 다시 지운다 */
async function sweepParts(store: Store, now: number, mine: Listing | null = null, replaced: Listing | null = null): Promise<void> {
  const shown = await store.get(BACKDROP_KEY).then((v) => ({ id: parseBackdrop(v)?.id }), () => null)
  const keep = shown ? shown.id : mine?.id
  const over = [replaced?.id, ...(shown ? [mine?.id] : [])]
  const known = [mine, replaced].flatMap((list) => (list ? partKeys(list) : []))
  const all = await store.keys().catch(() => known)
  const gone = all.filter((key) => {
    const [head, id] = key.split('.')
    return head === BACKDROP_KEY && id !== undefined && id !== keep && (over.includes(id) || (!!shown && !writing(id, now)))
  })
  await Promise.all(gone.map((key) => quiet(store.delete(key))))
}

/** 읽을 때의 정리: 목록이 가리키지 않고 쓰는 중도 아닌 조각을 지운다 (겹친 저장이나 쓰다 만 저장이 남긴 것) */
export const tidyBackdrop = (store: Store, now: number = Date.now()): Promise<void> => sweepParts(store, now)

/** 그림을 저장한다 (id: 이번 저장의 이름, backdropId 로 만든다. 조각 키에 들어가 다른 그림의 조각과 섞이지 않는다). 저장했으면 true.
 *  조각을 다 쓴 뒤에 목록을 쓰고, 그다음 주인 없는 조각을 지운다 (sweepParts). 갈아 끼울 그림은 목록을 쓰기 바로 전에 읽는다:
 *  조각을 쓰는 사이에 다른 패널이 넣은 그림도 내 목록이 덮으므로 그 조각까지 지운다.
 *  여러 패널의 저장·빼기가 겹치면 목록을 마지막에 바꾼 쪽이 남는다. 그 그림의 조각은 아무도 지우지 않는다.
 *  쓰다가 실패하면 이번 조각을 지우고 false: 목록은 아직 앞서 넣은 그림을 가리키므로 그 그림이 그대로 보인다 */
export async function saveBackdrop(store: Store, pic: Backdrop, id: string, now: number = Date.now()): Promise<boolean> {
  const parts = splitParts(pic.url)
  if (!parts.length || parts.length > MAX_PARTS) return false
  const { url, ...rest } = pic
  const list: Listing = { ...rest, id, parts: parts.length, chars: url.length }
  const mine = partKeys(list)
  let before: Listing | null = null
  try {
    for (const [i, part] of parts.entries()) await store.set(mine[i], part as never)
    before = parseBackdrop(await store.get(BACKDROP_KEY).catch(() => null))
    await store.set(BACKDROP_KEY, list as never)
  } catch {
    await Promise.all(mine.map((key) => quiet(store.delete(key))))
    return false
  }
  await sweepParts(store, now, list, before?.id === id ? null : before)
  return true
}

/** 그림을 뺀다. 목록을 먼저 지운다 (지우지 못하면 false 이고 그림은 그대로다). 그다음 그 그림의 조각과 주인 없는 조각을 지운다 */
export async function removeBackdrop(store: Store, now: number = Date.now()): Promise<boolean> {
  const before = parseBackdrop(await store.get(BACKDROP_KEY).catch(() => null))
  try {
    await store.delete(BACKDROP_KEY)
  } catch {
    return false
  }
  await sweepParts(store, now, null, before)
  return true
}

/** 차례로 하기: 맡긴 일을 앞서 맡긴 일이 끝난 뒤에 시작한다 (앞의 것이 실패해도 이어 간다).
 *  한 패널 안에서 넣기와 빼기가 이어질 때 저장소에 쓰는 일이 겹치지 않게 한다 */
export function inTurn(): <T>(work: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve()
  return (work) => {
    const mine = last.then(work)
    last = quiet(mine)
    return mine
  }
}

// ── 그림 검사와 줄이기 ──────────────────────────────────────────────

const text = (b: Uint8Array, at: number, n: number): string => String.fromCharCode(...b.subarray(at, at + n))
const starts = (b: Uint8Array, head: readonly number[]): boolean => head.every((v, i) => b[i] === v)
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/** 받는 그림인가: PNG·JPG·WebP. 파일 이름이나 file.type 이 아니라 내용의 첫 바이트로 본다 */
export function pictureKind(b: Uint8Array): 'png' | 'jpeg' | 'webp' | null {
  if (starts(b, PNG)) return 'png'
  if (starts(b, [0xff, 0xd8, 0xff])) return 'jpeg'
  if (text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WEBP') return 'webp'
  return null
}

/** 움직이는 그림인가: 움직이는 PNG 는 첫 IDAT 앞에 acTL 이 있고, 움직이는 WebP 는 VP8X 의 움직임 표시(0x02)가 켜져 있다.
 *  PNG 의 조각은 길이(4바이트, 부호 없음) + 이름(4) + 내용 + CRC(Cyclic Redundancy Check, 4)다. 깨진 파일의 길이를 믿고 따라가지 않는다:
 *  다음 조각이 파일 끝을 넘거나 앞으로 나아가지 못하면 거기서 그친다 (부호 있게 읽으면 큰 길이가 음수가 되어 제자리를 돈다) */
export function isMoving(b: Uint8Array): boolean {
  if (starts(b, PNG)) {
    for (let at = 8; at + 8 <= b.length; ) {
      const type = text(b, at + 4, 4)
      if (type === 'acTL') return true
      if (type === 'IDAT') return false
      const next = at + 12 + (((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0)
      if (next <= at || next > b.length) return false
      at = next
    }
    return false
  }
  return pictureKind(b) === 'webp' && text(b, 12, 4) === 'VP8X' && ((b[20] ?? 0) & 0x02) !== 0
}

/** 줄여 볼 순서 (가로 px, WebP 화질). 한도에 들어갈 때까지 앞에서부터 해 본다:
 *  가로 840px(작은 그림은 그대로)에서 화질을 내리고, 그래도 크면 가로를 15% 씩 줄인다 */
export function* shrinkTries(width: number, height: number): Generator<{ w: number; q: number }> {
  let w = Math.max(1, Math.min(width, OWN_WIDTH, Math.floor((MAX_HEIGHT * width) / height)))
  let q = 0.86
  for (;;) {
    yield { w, q }
    if (q > 0.5 + 1e-9) q = Math.round((q - 0.12) * 100) / 100
    else if (Math.round(w * 0.85) >= MIN_WIDTH) [w, q] = [Math.round(w * 0.85), 0.74]
    else return
  }
}

/** 놓는 방법과 그림 크기가 맞는지. kind 는 안내 문구(i18n 의 ownAdvice)의 이름, n 은 그 문구에 넣는 가로(px) */
export type Advice = { kind: 'tileGood' | 'tileBad' | 'narrow' | 'shrunk' | 'cropped' | 'good'; good: boolean; n?: number }
export function adviceOf(pic: Pick<Backdrop, 'w' | 'h' | 'sw'>, fit: Fit): Advice {
  if (fit === 'tile') return tileFits(pic.w, pic.h) ? { kind: 'tileGood', good: true } : { kind: 'tileBad', good: false }
  if (pic.w < OWN_WIDTH) return { kind: 'narrow', good: false, n: pic.w }
  if (pic.sw < OWN_WIDTH) return { kind: 'shrunk', good: false, n: pic.sw }
  if (fit === 'fill' && pic.h / pic.w < TALL) return { kind: 'cropped', good: false }
  return { kind: 'good', good: true }
}

// ── 그림에서 뽑는 색 ──────────────────────────────────────────────

/** 그림 맨 아래 줄(RGBA)의 평균 색. 위에 맞춘 그림이 끝난 아래를 이 색으로 잇는다. 투명한 점은 빼고, 모두 투명하면 null */
export function edgeColor(row: ArrayLike<number>): string | null {
  const sum = [0, 0, 0]
  let weight = 0
  for (let i = 0; i + 3 < row.length; i += 4) {
    const a = row[i + 3] / 255
    for (const c of [0, 1, 2]) sum[c] += row[i + c] * a
    weight += a
  }
  return weight ? hexOf(sum.map((v) => Math.round(v / weight)) as Rgb) : null
}

/** 그림(RGBA)에서 가장 많은 색조 (도, 10도 칸의 가운데). 채도가 있는 점만 세고 채도만큼 무게를 준다. 무채색 그림은 null */
export function hueOf(px: ArrayLike<number>): number | null {
  const bins = new Array<number>(36).fill(0)
  for (let i = 0; i + 3 < px.length; i += 4) {
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]]
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)]
    const chroma = max - min
    if (chroma < 18 || !px[i + 3]) continue
    const h = max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4
    bins[Math.floor(h * 6) % 36] += chroma
  }
  const most = Math.max(...bins)
  return most ? bins.indexOf(most) * 10 + 5 : null
}

// ── 화면 ──────────────────────────────────────────────

const INK = rgbOf('#1C1200') // 폴더 위의 bot 글자색 (패널 CSS 의 --fd-ink)
/** 그림 위에서는 흐린 글자를 조금 더 짙게 한다 */
const OWN_MUTED = { light: '#667079', dark: '#B9C0C7' }
const OWN_BAR = { light: '#F1F3F5', dark: '#2B2D35' }

/** 그림의 색조로 만든 폴더 색. bot 글자가 4.5:1 로 읽히는 데까지만 밝힌다 */
const folderOf = (hue: number, dark: boolean): string => hexOf(readable(rgbOf(hslHex(hue, 50, dark ? 58 : 76)), [INK], [4.5], [255, 255, 255]))

/** 내 그림 테마의 보고 있는 곳 색 (custom.ts 의 viewCss 에 넘긴다): 그림의 색조에서 만든다. 무채색 그림이면 기본 색을 쓴다 */
export function ownView(pic: Pick<Backdrop, 'hue'>): ViewLook {
  const h = pic.hue
  return {
    light: { base: { '--muted': OWN_MUTED.light }, ...(h === null ? {} : { accent: [hslHex(h, 60, 42), hslHex(h, 65, 25)] as const, mix: 18 }) },
    dark: { base: { '--muted': OWN_MUTED.dark }, ...(h === null ? {} : { accent: [hslHex(h, 60, 68), hslHex(h, 80, 84)] as const, mix: 24 }) }
  }
}

/** 상태 알약을 비치지 않는 색으로 칠하는 규칙: 바탕색(on)에 상태 색을 물들인다 (기본 테마의 알약이 Orca 바탕 위에서 보이는 색).
 *  본 스타일의 알약은 반투명이라, 아래가 그림이거나 흰색보다 짙은 테마 바탕이면 상태 글자가 흐려진다 */
export const pillCss = (on: string): string => `.gc>span{background:color-mix(in srgb,var(--pc,var(--idle)) 16%,${on})}`

/** 내 그림 테마의 CSS. 그림은 여기에 넣지 않고 패널이 <html> 에 두는 --own-pic 변수로 부른다 (긴 글자를 다시 견주지 않게).
 *  위에 맞추기: 그림의 비율대로 위에 놓고 아래 38% 를 서서히 지워 그림 끝 색(--own-base)으로 잇는다.
 *  그림 위에 바로 놓이는 글자(폴더 줄, 칸 제목, 맨 위 버튼, 닫은 세션)에는 반투명 받침을 깔고, 설정 화면에서는 그림을 숨긴다 */
export function ownCss(pic: Pick<Backdrop, 'w' | 'h' | 'edge' | 'hue'>, fit: Fit, veil: Veil): string {
  const base = fit === 'tile' || !pic.edge ? 'var(--orca-background)' : pic.edge
  const fade = 'linear-gradient(#000 62%,transparent)'
  const place =
    fit === 'tile' ? `inset:0;background-repeat:repeat;background-size:${Math.round(Math.min(pic.w / 2, 160))}px auto`
    : fit === 'fill' ? 'inset:0;background-size:cover;background-position:50% 0'
    : `top:0;left:0;right:0;aspect-ratio:${pic.w}/${pic.h};background-size:100% 100%;-webkit-mask-image:${fade};mask-image:${fade}`
  const colors = perMode((mode, root) => {
    const dark = mode === 'dark'
    const folder = pic.hue === null ? '' : `;--fd:${folderOf(pic.hue, dark)};--fd-back:${hslHex(pic.hue, 38, dark ? 42 : 60)};--fd-line:${hslHex(pic.hue, 35, dark ? 22 : 34)}`
    return `${root}{--own-base:${base};--muted:${OWN_MUTED[mode]};--bar:color-mix(in srgb,${OWN_BAR[mode]} 90%,transparent)${folder}}`
  })
  return (
    colors +
    'html{background:var(--own-base)}body{background:transparent}html:has(body.set-open){background:var(--orca-background)}body.set-open #lt{display:none}' +
    `.lt-own{background-image:var(--own-pic);background-repeat:no-repeat;${place}}.lt-veil{inset:0;background:var(--orca-background);opacity:${VEIL[veil]}}` +
    '.gh,.cl-sec,.sec>span,.sec button,#bar button{background:color-mix(in srgb,var(--orca-background) 84%,transparent);border-radius:var(--r-in)}' +
    pillCss('var(--orca-background)') + // 그림이 비치지 않게
    '.gh+.gh::before,.kid+.gh::before{display:none}.sec>span{padding:1px 6px;margin-left:-4px}.cl-sec{border-top:0;padding:4px 6px;border-radius:var(--r)}'
  )
}
