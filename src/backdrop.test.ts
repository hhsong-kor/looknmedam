// 내 그림 테마 (순수 함수): 나눠 저장, 그림 검사, 안내, 색 뽑기, CSS
import { assert, test } from 'orca/testing'
import {
  adviceOf, BACKDROP_KEY, edgeColor, hueOf, isBackdropKey, isMoving, MAX_BACKDROP_CHARS, MAX_PARTS, OWN_WIDTH, ownCss, ownView, parseBackdrop, parseLocalBackdrop, partKey, pictureKind,
  readBackdrop, removeBackdrop, saveBackdrop, shrinkTries, splitParts, tileFits, type Backdrop, type Store
} from './backdrop'
import { contrast, rgbOf } from './color'
import { MAX_SAVE_CHARS } from './custom'

const HEAD = 'data:image/webp;base64,'
const picture = (chars: number, fill = 'A'): Backdrop => ({ url: HEAD + fill.repeat(chars - HEAD.length), w: 1600, h: 900, sw: 840, edge: '#CFE0E2', hue: 205, name: '산_풍경.png' })

/** 저장소 흉내: 값들과 한 일의 기록. fail 이 true 를 돌려주는 요청은 실패한다 */
function fakeStore(fail: (op: string, key: string) => boolean = () => false) {
  const data = new Map<string, unknown>()
  const log: string[] = []
  const run = async <T>(op: string, key: string, work: () => T): Promise<T> => {
    log.push(`${op} ${key}`)
    if (fail(op, key)) throw new Error('fail')
    return work()
  }
  const store: Store = {
    get: (key) => run('get', key, () => data.get(key) ?? null),
    set: (key, value) => run('set', key, () => void data.set(key, value)),
    delete: (key) => run('delete', key, () => void data.delete(key)),
    keys: () => run('keys', '', () => [...data.keys()])
  }
  return { store, data, log }
}

test('나누기: 요청 하나의 한도(60,000자)씩 자르고, 이으면 원래 그림이다', () => {
  const url = picture(150_001).url
  const parts = splitParts(url)
  assert.deepEqual(parts.map((p) => p.length), [60_000, 60_000, 30_001])
  assert.equal(parts.join(''), url)
  assert.deepEqual(splitParts('abc', 2), ['ab', 'c'])
  assert.deepEqual(splitParts('abcd', 2), ['ab', 'cd'])
  assert.deepEqual(splitParts('', 2), [])
})

test('저장: 조각을 여러 키에 쓰고 목록을 맨 나중에 쓴다. 다시 읽으면 같은 그림이다', async () => {
  const { store, data, log } = fakeStore()
  const pic = picture(130_000)
  assert.equal(await saveBackdrop(store, pic, 'a1'), true)
  assert.deepEqual([...data.keys()].sort(), [BACKDROP_KEY, partKey('a1', 0), partKey('a1', 1), partKey('a1', 2)].sort())
  for (const [key, value] of data) if (key !== BACKDROP_KEY) assert.ok((value as string).length <= MAX_SAVE_CHARS)
  // 그림(data URL)은 조각에만 있고 목록에는 없다
  assert.ok(!JSON.stringify(data.get(BACKDROP_KEY)).includes('base64'))
  const sets = log.filter((l) => l.startsWith('set '))
  assert.equal(sets.at(-1), `set ${BACKDROP_KEY}`)
  assert.deepEqual(await readBackdrop(store), pic)
})

test('저장: 한도(조각 넷)를 넘는 그림은 쓰지 않는다', async () => {
  const { store, data } = fakeStore()
  assert.equal(MAX_BACKDROP_CHARS, MAX_PARTS * MAX_SAVE_CHARS)
  assert.equal(await saveBackdrop(store, picture(MAX_BACKDROP_CHARS + 1), 'big'), false)
  assert.equal(data.size, 0)
  assert.equal(await saveBackdrop(store, picture(MAX_BACKDROP_CHARS), 'max'), true)
  assert.equal(data.size, MAX_PARTS + 1)
})

test('저장: 조각을 쓰다 실패하면 쓰던 조각을 지우고, 앞서 넣은 그림이 그대로 읽힌다', async () => {
  let broken = false
  const { store, data } = fakeStore((op, key) => broken && op === 'set' && key === partKey('new', 1))
  const old = picture(70_000, 'B')
  assert.equal(await saveBackdrop(store, old, 'old'), true)
  broken = true
  assert.equal(await saveBackdrop(store, picture(130_000), 'new'), false)
  assert.deepEqual(await readBackdrop(store), old)
  assert.deepEqual([...data.keys()].filter((k) => k.startsWith(`${BACKDROP_KEY}.new.`)), [])
})

test('저장: 목록을 쓰다 실패해도 앞서 넣은 그림이 그대로이고 새 조각은 남지 않는다', async () => {
  let broken = false
  const { store, data } = fakeStore((op, key) => broken && op === 'set' && key === BACKDROP_KEY)
  const old = picture(70_000, 'B')
  await saveBackdrop(store, old, 'old')
  broken = true
  assert.equal(await saveBackdrop(store, picture(130_000), 'new'), false)
  assert.deepEqual(await readBackdrop(store), old)
  assert.deepEqual([...data.keys()].sort(), [BACKDROP_KEY, partKey('old', 0), partKey('old', 1)].sort())
})

test('바꾸기: 새 그림을 넣으면 옛 조각과 실패해서 남은 조각이 모두 지워진다', async () => {
  const { store, data } = fakeStore()
  await saveBackdrop(store, picture(130_000, 'B'), 'old')
  data.set(partKey('lost', 0), 'x') // 예전에 쓰다 만 조각 (지우기도 실패했던 것)
  data.set('character.all', 'keep') // 다른 설정은 건드리지 않는다
  const next = picture(61_000)
  assert.equal(await saveBackdrop(store, next, 'new'), true)
  assert.deepEqual([...data.keys()].sort(), [BACKDROP_KEY, partKey('new', 0), partKey('new', 1), 'character.all'].sort())
  assert.deepEqual(await readBackdrop(store), next)
})

test('바꾸기: 키 목록을 못 읽어도 앞서 넣은 그림의 조각은 지운다', async () => {
  const { store, data } = fakeStore((op) => op === 'keys')
  await saveBackdrop(store, picture(130_000, 'B'), 'old')
  await saveBackdrop(store, picture(61_000), 'new')
  assert.deepEqual([...data.keys()].sort(), [BACKDROP_KEY, partKey('new', 0), partKey('new', 1)].sort())
})

test('빼기: 목록을 먼저 지우고 조각을 지운다. 남는 키가 없다', async () => {
  const { store, data, log } = fakeStore()
  await saveBackdrop(store, picture(130_000), 'a1')
  data.set('theme', { id: 'own' })
  log.length = 0
  assert.equal(await removeBackdrop(store), true)
  assert.equal(log.filter((l) => l.startsWith('delete '))[0], `delete ${BACKDROP_KEY}`)
  assert.deepEqual([...data.keys()], ['theme'])
  assert.equal(await readBackdrop(store), null)
})

test('빼기: 목록을 지우지 못하면 false 이고 그림은 그대로다', async () => {
  let broken = false
  const { store } = fakeStore((op, key) => broken && op === 'delete' && key === BACKDROP_KEY)
  const pic = picture(70_000)
  await saveBackdrop(store, pic, 'a1')
  broken = true
  assert.equal(await removeBackdrop(store), false)
  assert.deepEqual(await readBackdrop(store), pic)
})

test('읽기: 조각이 빠지거나 길이가 다르거나 그림이 아니면 그림 없음으로 친다 (깨진 그림을 보이지 않는다)', async () => {
  const saved = async () => {
    const f = fakeStore()
    await saveBackdrop(f.store, picture(130_000), 'a1')
    return f
  }
  const missing = await saved()
  missing.data.delete(partKey('a1', 1))
  assert.equal(await readBackdrop(missing.store), null)
  const short = await saved()
  short.data.set(partKey('a1', 2), 'AAA')
  assert.equal(await readBackdrop(short.store), null)
  const wrong = await saved()
  wrong.data.set(partKey('a1', 0), 42)
  assert.equal(await readBackdrop(wrong.store), null)
  const script = await saved()
  script.data.set(partKey('a1', 0), ('javascript:alert(1)//' + 'A'.repeat(MAX_SAVE_CHARS)).slice(0, MAX_SAVE_CHARS))
  assert.equal(await readBackdrop(script.store), null)
  // 목록이 없거나 모양이 틀려도 같다
  assert.equal(await readBackdrop(fakeStore().store), null)
  const bad = await saved()
  bad.data.set(BACKDROP_KEY, { id: 'a1', parts: 99, chars: 130_000 })
  assert.equal(await readBackdrop(bad.store), null)
})

test('읽기: 저장소를 못 읽으면 그림 없음이 아니라 실패다 (보이던 그림을 지우지 않게)', async () => {
  let broken = false
  const { store } = fakeStore((op, key) => broken && op === 'get' && key === partKey('a1', 1))
  await saveBackdrop(store, picture(130_000), 'a1')
  broken = true
  await assert.rejects(readBackdrop(store))
})

test('목록 검사: CSS 와 화면에 들어가는 값이라 모양이 맞는 것만 받는다', () => {
  const ok = { id: 'a1', parts: 2, chars: 70_000, w: 1600, h: 900, sw: 840, edge: '#CFE0E2', hue: 205, name: 'a.png' }
  assert.deepEqual(parseBackdrop(ok), ok)
  assert.equal(parseBackdrop(null), null)
  assert.equal(parseBackdrop({ ...ok, id: 'a.1' }), null)
  assert.equal(parseBackdrop({ ...ok, parts: 0 }), null)
  assert.equal(parseBackdrop({ ...ok, parts: MAX_PARTS + 1 }), null)
  assert.equal(parseBackdrop({ ...ok, w: '1600' }), null)
  assert.equal(parseBackdrop({ ...ok, h: 0 }), null)
  // 색과 색조가 이상하면 그림은 쓰되 색은 뽑지 않은 것으로 친다
  assert.equal(parseBackdrop({ ...ok, edge: 'red;}body{display:none' })?.edge, null)
  assert.equal(parseBackdrop({ ...ok, hue: 999 })?.hue, null)
  assert.equal(parseBackdrop({ ...ok, name: 42 })?.name, '')
  assert.equal(parseBackdrop({ ...ok, name: 'x'.repeat(500) })?.name.length, 80)
  assert.ok(isBackdropKey(BACKDROP_KEY))
  assert.ok(!isBackdropKey(partKey('a1', 0))) // 조각이 바뀔 때마다 다시 읽지 않는다: 목록이 맨 나중에 바뀐다
})

const bytes = (...parts: (string | Iterable<number>)[]) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : [...p])))
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const chunk = (type: string, size = 0) => bytes([0, 0, 0, size], type, new Array(size + 4).fill(0))

test('이 창에 기억해 둔 그림(localStorage)도 같은 규칙으로 검사한다: 그림이 아니거나 한도를 넘거나 크기가 틀리면 없는 것으로', () => {
  const pic = picture(500)
  assert.deepEqual(parseLocalBackdrop(JSON.parse(JSON.stringify(pic))), pic)
  // 기억해 둔 것이 없다 (null), 깨졌다 (글자·배열)
  for (const v of [null, undefined, 'x', [], {}]) assert.equal(parseLocalBackdrop(v), null)
  // 그림 자리에 다른 것이 들어 있다: CSS 의 url() 에 들어가는 값이라 data URL 만 받는다
  for (const url of ['https://example.com/a.png', 'data:text/html;base64,AAAA', HEAD + 'A")};x{', 7])
    assert.equal(parseLocalBackdrop({ ...pic, url }), null)
  assert.equal(parseLocalBackdrop(picture(MAX_BACKDROP_CHARS + 1)), null)
  assert.equal(parseLocalBackdrop({ ...pic, w: 0 }), null)
  // 색·색조·이름만 틀리면 그것만 없는 것으로 친다
  assert.deepEqual(parseLocalBackdrop({ ...pic, edge: 'red', hue: 400, name: 3 }), { ...pic, edge: null, hue: null, name: '' })
  // 저장소의 목록에만 있는 값(id·parts·chars)은 따라오지 않는다
  assert.deepEqual(Object.keys(parseLocalBackdrop({ ...pic, id: 'zz', parts: 3, chars: 9 }) ?? {}).sort(), ['edge', 'h', 'hue', 'name', 'sw', 'url', 'w'])
})

test('그림 종류는 파일 이름이 아니라 내용으로 본다: PNG·JPG·WebP 만', () => {
  assert.equal(pictureKind(bytes(PNG_HEAD, chunk('IHDR', 13))), 'png')
  assert.equal(pictureKind(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16], 'JFIF')), 'jpeg')
  assert.equal(pictureKind(bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8 ')), 'webp')
  assert.equal(pictureKind(bytes('GIF89a')), null)
  assert.equal(pictureKind(bytes('<svg xmlns="http://www.w3.org/2000/svg"/>')), null)
  assert.equal(pictureKind(bytes('RIFF', [0, 0, 0, 0], 'WAVE')), null)
  assert.equal(pictureKind(new Uint8Array()), null)
})

test('움직이는 그림은 받지 않는다: 움직이는 PNG(acTL)와 움직이는 WebP(VP8X 의 움직임 표시)', () => {
  assert.equal(isMoving(bytes(PNG_HEAD, chunk('IHDR', 13), chunk('IDAT', 4), chunk('IEND'))), false)
  assert.equal(isMoving(bytes(PNG_HEAD, chunk('IHDR', 13), chunk('acTL', 8), chunk('IDAT', 4))), true)
  // IDAT 뒤의 acTL 은 움직이는 PNG 가 아니다 (규격: 첫 IDAT 앞에 있어야 한다)
  assert.equal(isMoving(bytes(PNG_HEAD, chunk('IHDR', 13), chunk('IDAT', 4), chunk('acTL', 8))), false)
  const webp = (flags: number) => bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8X', [10, 0, 0, 0], [flags, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  assert.equal(isMoving(webp(0x10)), false)
  assert.equal(isMoving(webp(0x02)), true)
  assert.equal(isMoving(bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8 ', [0, 0, 0, 0])), false)
  assert.equal(isMoving(bytes([0xff, 0xd8, 0xff])), false)
  // 잘린 파일에서도 끝을 넘겨 읽지 않는다
  assert.equal(isMoving(bytes(PNG_HEAD, [0, 0, 0])), false)
})

test('움직이는 그림 검사는 깨진 파일에서도 곧 끝난다: 조각 길이의 맨 윗자리가 켜진 PNG, 파일 끝을 넘는 길이, 잘린 파일, 같은 모양의 WebP', () => {
  // 길이 FF FF FF F4: 부호 있게 읽으면 -12 라 다음 자리가 제자리다 (16바이트)
  assert.equal(isMoving(bytes(PNG_HEAD, [0xff, 0xff, 0xff, 0xf4], 'IHDR')), false)
  // 빈 IHDR 다음의 길이 FF FF FF E8: 부호 있게 읽으면 -24 라 앞 조각으로 되돌아간다 (32바이트)
  assert.equal(isMoving(bytes(PNG_HEAD, chunk('IHDR'), [0xff, 0xff, 0xff, 0xe8], 'tEXt', [0, 0, 0, 0])), false)
  // 길이 80 00 00 00: 부호 있게 읽으면 파일 앞쪽 멀리로 간다
  assert.equal(isMoving(bytes(PNG_HEAD, [0x80, 0, 0, 0], 'IHDR', [0, 0, 0, 0])), false)
  // 길이가 파일 끝을 넘는 조각: 그 뒤는 읽지 않는다 (그 안에 acTL 글자가 있어도 조각 이름이 아니다)
  assert.equal(isMoving(bytes(PNG_HEAD, [0, 0, 1, 0], 'IHDR', new Array(8).fill(0), 'acTL', new Array(8).fill(0))), false)
  assert.equal(isMoving(bytes(PNG_HEAD, [0x7f, 0xff, 0xff, 0xff], 'IHDR')), false)
  // 잘린 파일: 조각 머리(길이 4 + 이름 4)가 다 오기 전에 끝났다
  assert.equal(isMoving(bytes(PNG_HEAD, chunk('IHDR', 13), [0, 0, 0, 8], 'ac')), false)
  assert.equal(isMoving(bytes(PNG_HEAD)), false)
  // 끝까지 IDAT 가 없는 파일도 조각 수만큼만 돈다
  assert.equal(isMoving(bytes(PNG_HEAD, chunk('IHDR', 13), chunk('tEXt', 4), chunk('tEXt'))), false)
  // WebP: 조각을 따라가지 않고 VP8X 의 표시 한 바이트만 본다. 길이 칸이 무엇이든, 표시 앞에서 잘렸든 곧 답한다
  const riff = (...rest: (string | number[])[]) => bytes('RIFF', [0xff, 0xff, 0xff, 0xff], 'WEBP', ...rest)
  assert.equal(isMoving(riff('VP8X', [0xff, 0xff, 0xff, 0xff], [0x02])), true)
  assert.equal(isMoving(riff('VP8X', [0xff, 0xff, 0xff, 0xff], [0x10])), false)
  assert.equal(isMoving(riff('VP8X', [10, 0, 0, 0])), false) // 표시 바이트 앞에서 잘렸다
  assert.equal(isMoving(riff('VP8')), false)
  assert.equal(isMoving(riff()), false)
  assert.equal(isMoving(riff('ANIM', [0xff, 0xff, 0xff, 0xf4], [0x02])), false) // VP8X 가 아닌 자리의 같은 바이트
})

test('줄이기 순서: 가로 840px 에서 시작해 화질을 내리고, 그래도 크면 가로를 줄인다', () => {
  const tries = [...shrinkTries(1600, 900)]
  assert.deepEqual(tries.slice(0, 4).map((t) => [t.w, +t.q.toFixed(2)]), [[OWN_WIDTH, 0.86], [OWN_WIDTH, 0.74], [OWN_WIDTH, 0.62], [OWN_WIDTH, 0.5]])
  assert.deepEqual([tries[4].w, tries[4].q], [Math.round(OWN_WIDTH * 0.85), 0.74])
  assert.ok(tries.every((t, i) => i === 0 || t.w <= tries[i - 1].w))
  assert.ok(tries.length < 60) // 끝이 있다
  assert.ok((tries.at(-1) as { w: number }).w >= 64)
  // 작은 그림은 키우지 않는다
  assert.equal([...shrinkTries(256, 256)][0].w, 256)
  // 아주 긴 그림은 세로가 4000px 를 넘지 않게 가로를 줄여 시작한다
  const tall = [...shrinkTries(1000, 20_000)][0]
  assert.ok(Math.round((tall.w * 20_000) / 1000) <= 4000)
})

test('안내: 놓는 방법과 그림 크기가 맞지 않으면 알린다', () => {
  const pic = (w: number, h: number, sw = Math.min(w, OWN_WIDTH)) => ({ w, h, sw })
  assert.deepEqual(adviceOf(pic(256, 256), 'tile'), { kind: 'tileGood', good: true })
  assert.deepEqual(adviceOf(pic(1600, 900), 'tile'), { kind: 'tileBad', good: false })
  assert.deepEqual(adviceOf(pic(600, 600), 'tile'), { kind: 'tileBad', good: false }) // 정사각형이어도 크면 무늬가 아니다
  assert.deepEqual(adviceOf(pic(360, 240), 'top'), { kind: 'narrow', good: false, n: 360 })
  assert.deepEqual(adviceOf(pic(1600, 900, 520), 'top'), { kind: 'shrunk', good: false, n: 520 })
  assert.deepEqual(adviceOf(pic(1600, 900), 'fill'), { kind: 'cropped', good: false })
  assert.deepEqual(adviceOf(pic(1000, 2200), 'fill'), { kind: 'good', good: true })
  assert.deepEqual(adviceOf(pic(1600, 900), 'top'), { kind: 'good', good: true })
  assert.ok(tileFits(256, 256) && tileFits(512, 480) && !tileFits(513, 513) && !tileFits(256, 128))
})

test('그림 끝 색: 맨 아래 줄의 평균 (투명한 점은 빼고), 모두 투명하면 없음', () => {
  assert.equal(edgeColor([255, 0, 0, 255, 0, 0, 255, 255]), '#800080')
  assert.equal(edgeColor([10, 20, 30, 255, 200, 200, 200, 0]), '#0A141E')
  assert.equal(edgeColor([0, 0, 0, 0, 0, 0, 0, 0]), null)
  assert.equal(edgeColor([]), null)
})

test('색조: 채도가 있는 점들 가운데 가장 많은 색조. 무채색 그림은 없음', () => {
  const px = (...colors: number[][]) => colors.flatMap((c) => [...c, 255])
  assert.equal(hueOf(px([255, 0, 0], [250, 10, 10], [0, 0, 255])), 5) // 빨강 (0~10도 칸의 가운데)
  assert.equal(hueOf(px([0, 255, 0])), 125)
  assert.equal(hueOf(px([0, 0, 255], [10, 10, 250], [255, 0, 0])), 245)
  assert.equal(hueOf(px([120, 120, 120], [130, 128, 125])), null)
  assert.equal(hueOf([]), null)
})

const PIC = { w: 1600, h: 900, edge: '#CFE0E2', hue: 205 }

test('내 그림 CSS: 놓는 방법 셋과 진하기 셋. 그림 자체는 CSS 에 넣지 않고 변수로 부른다', () => {
  const top = ownCss(PIC, 'top', 'mid')
  assert.ok(top.includes('aspect-ratio:1600/900'))
  assert.ok(top.includes('mask-image:linear-gradient(#000 62%,transparent)'))
  assert.ok(top.includes('--own-base:#CFE0E2')) // 그림이 끝난 아래는 그림 끝 색으로 이어진다
  const fill = ownCss(PIC, 'fill', 'mid')
  assert.ok(fill.includes('background-size:cover'))
  assert.ok(!fill.includes('mask-image'))
  const tile = ownCss({ ...PIC, w: 256, h: 256 }, 'tile', 'mid')
  assert.ok(tile.includes('background-repeat:repeat'))
  assert.ok(tile.includes('background-size:128px auto'))
  assert.ok(tile.includes('--own-base:var(--orca-background)'))
  assert.ok(ownCss({ ...PIC, w: 1600 }, 'tile', 'mid').includes('background-size:160px auto')) // 큰 그림도 무늬 한 칸은 160px 까지
  assert.ok(ownCss({ ...PIC, edge: null }, 'top', 'mid').includes('--own-base:var(--orca-background)'))
  // 옅게일수록 그림 위의 가림막이 짙다
  const veil = (css: string) => Number(/\.lt-veil\{[^}]*opacity:([\d.]+)/.exec(css)?.[1])
  assert.ok(veil(ownCss(PIC, 'top', 'high')) > veil(top) && veil(top) > veil(ownCss(PIC, 'top', 'low')))
  for (const css of [top, fill, tile]) {
    assert.ok(css.includes('var(--own-pic)'))
    assert.ok(!css.includes('data:'))
    // 그림 위에 바로 놓이는 글자에는 반투명 받침, 설정 화면에서는 그림을 숨긴다
    assert.ok(css.includes('.gh,.cl-sec,.sec>span,.sec button,#bar button{background:color-mix(in srgb,var(--orca-background) 84%,transparent)'))
    assert.ok(css.includes('body.set-open #lt{display:none}'))
  }
})

test('내 그림에서 뽑은 색조로 보고 있는 곳과 폴더 색을 정한다. 폴더 위 bot 글자는 어느 색조에서도 4.5:1 이상', () => {
  const ink = rgbOf('#1C1200')
  for (let hue = 5; hue < 360; hue += 10) {
    const css = ownCss({ ...PIC, hue }, 'top', 'mid')
    const folders = [...css.matchAll(/--fd:(#[0-9A-F]{6})/g)].map((m) => m[1])
    assert.equal(folders.length, 2) // 밝게·어둡게
    for (const fd of folders) assert.ok(contrast(ink, rgbOf(fd)) >= 4.5, `hue ${hue}: ${fd}`)
    const view = ownView({ hue })
    assert.ok(view.light.accent && view.dark.accent)
  }
  // 무채색 그림: 색을 뽑지 않는다 (보고 있는 곳과 폴더는 기본 색)
  assert.ok(!ownCss({ ...PIC, hue: null }, 'top', 'mid').includes('--fd:'))
  assert.equal(ownView({ hue: null }).light.accent, undefined)
})
