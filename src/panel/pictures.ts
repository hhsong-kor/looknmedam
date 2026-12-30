// 올린 그림을 읽고 저장할 크기로 줄인다 (canvas). 화면의 다른 곳은 건드리지 않는다
import { containSize, coverCrop, keepsGif, MAX_SAVE_CHARS, MOVING_PX, PICTURE_PX } from '../custom'
import { gifDataUrl, isGif, movingWebp, parseGif, type Gif } from '../gif'

const SIZE = PICTURE_PX
/** 읽는 그림 파일의 크기 한도 */
export const MAX_FILE_BYTES = 20 * 1024 * 1024

/** 그 크기의 새 canvas 에 곱게 줄여 그린다 */
export function drawOn(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.imageSmoothingQuality = 'high'
  draw(ctx)
  return canvas
}

/** 그림을 가운데 정사각형으로 잘라 한 변 px 인 canvas 에 그린다 */
function squareCanvas(pic: CanvasImageSource, w: number, h: number, px: number): HTMLCanvasElement {
  const { sx, sy, size } = coverCrop(w, h)
  return drawOn(px, px, (ctx) => ctx.drawImage(pic, sx, sy, size, size, 0, 0, px, px))
}

/** 그림을 자르지 않고 비율대로 줄여 긴 쪽이 px 인 canvas 에 그린다 (폴더 속 그림).
 *  square 면 한 변 px 인 정사각형의 가운데에 넣고 남는 곳은 투명하게 둔다 (움직이는 WebP 는 장면이 정사각형이어야 한다) */
function wholeCanvas(pic: CanvasImageSource, w: number, h: number, px: number, square = false): HTMLCanvasElement {
  const size = containSize(w, h, px)
  const [width, height] = square ? [px, px] : [size.w, size.h]
  return drawOn(width, height, (ctx) => ctx.drawImage(pic, 0, 0, w, h, Math.round((width - size.w) / 2), Math.round((height - size.h) / 2), size.w, size.h))
}

export function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => resolve(reader.result as string)
    reader.readAsDataURL(file)
  })
}

export function openPicture(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const pic = new Image()
    pic.onerror = () => reject(new Error('decode'))
    pic.onload = () => resolve(pic)
    pic.src = url
  })
}

/** 큰 GIF 를 96px 의 움직이는 WebP 로 줄인다 (#11). 하지 못하면 null. uncut(폴더 속 그림)이면 장면을 자르지 않고 통째로 넣는다 */
async function shrinkGif(gif: Gif, uncut: boolean, stopped: () => boolean): Promise<string | null> {
  try {
    const screen = document.createElement('canvas')
    screen.width = gif.width
    screen.height = gif.height
    const ctx = screen.getContext('2d')
    if (!ctx) return null
    const whole = ctx.createImageData(gif.width, gif.height)
    const toThumb = (pixels: Uint8ClampedArray) => {
      whole.data.set(pixels)
      ctx.putImageData(whole, 0, 0)
      return uncut ? wholeCanvas(screen, gif.width, gif.height, MOVING_PX, true) : squareCanvas(screen, gif.width, gif.height, MOVING_PX)
    }
    const encode = (thumb: HTMLCanvasElement, quality: number) => {
      const url = thumb.toDataURL('image/webp', quality)
      return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0))
    }
    return await movingWebp(gif, MOVING_PX, toThumb, encode, MAX_SAVE_CHARS, stopped)
  } catch (e) {
    console.warn('looknmedam: could not shrink the GIF', e)
    return null
  }
}

/** 올린 그림을 128px 정사각형 PNG(크면 JPEG) data URL 로 줄인다. SVG 도 여기서 그림으로 바뀐다.
 *  whole(폴더 속 그림)이면 가운데를 자르지 않고 그림 전체를 비율대로 줄인다 (긴 쪽 128px).
 *  GIF 는 한도 안이면 그대로, 넘으면 움직이는 WebP 로 줄인다. 움직이던 GIF 를 멈춘 그림으로밖에 줄이지 못했으면 still.
 *  opened: 읽을 수 있는 그림임을 확인했을 때 (이 일이 뒤로 밀렸으면 false). 읽지 못한 파일은 하던 일을 멈추게 하지 않는다.
 *  slow: 오래 걸리는 일을 시작할 때. 뒤에 시킨 일이 있어 그만뒀으면 null */
export async function shrink(file: File, whole: boolean, on: { opened: () => boolean; slow: () => void; stopped: () => boolean }): Promise<{ url: string; still: boolean } | null> {
  // GIF 인지는 내용으로 본다: file.type 은 확장자로 정해져서 비어 있거나 틀릴 수 있다
  const isGifFile = isGif(new Uint8Array(await file.slice(0, 6).arrayBuffer()))
  if (!isGifFile && !/^image\/(png|jpeg|gif|webp|svg\+xml)$/.test(file.type)) throw new Error('type')
  let bytes: Uint8Array | null = null
  let source: string
  if (isGifFile) {
    bytes = new Uint8Array(await file.arrayBuffer())
    source = gifDataUrl(bytes)
  } else source = await readDataUrl(file)
  const pic = await openPicture(source)
  if (!on.opened()) return null
  let still = false
  if (bytes) {
    // 읽을 수 있는 GIF 인지는 위에서 그림으로 열어 봤다
    if (keepsGif('image/gif', source)) return { url: source, still }
    on.slow()
    const gif = parseGif(bytes)
    const url = gif && (await shrinkGif(gif, whole, on.stopped))
    if (on.stopped()) return null
    if (url) return { url, still }
    still = gif?.frames.length !== 1 // 처음부터 한 장면뿐인 GIF 는 멈춘 그림이 맞다
  }
  const [w, h] = [pic.naturalWidth || SIZE, pic.naturalHeight || SIZE]
  const canvas = whole ? wholeCanvas(pic, w, h, SIZE) : squareCanvas(pic, w, h, SIZE)
  let url = canvas.toDataURL('image/png')
  // 통째로 넣는 그림은 투명한 곳이 있을 수 있다. JPEG 는 그곳을 검게 칠하므로 그 전에 투명도가 남는 WebP 로 줄여 본다
  if (whole && url.length > MAX_SAVE_CHARS) url = canvas.toDataURL('image/webp', 0.9)
  if (url.length > MAX_SAVE_CHARS) url = canvas.toDataURL('image/jpeg', 0.85)
  if (url.length > MAX_SAVE_CHARS) throw new Error('size')
  return { url, still }
}
