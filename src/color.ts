// 색 계산 (순수 함수): 섞기, WCAG(Web Content Accessibility Guidelines) 대비, 대비가 모자란 글자색 옮기기.
// 보고 있는 워크스페이스 색(custom.ts 의 viewCss)과 테마(themes.ts)가 함께 쓴다
export type Rgb = [number, number, number]

export const rgbOf = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
export const hexOf = (c: Rgb): string => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
/** CSS color-mix(in srgb, a, b share) 와 같은 섞기 */
export const blend = (a: Rgb, b: Rgb, share: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * share)) as Rgb
/** 두 #rrggbb 를 섞은 #RRGGBB (pct 는 b 의 몫, %) */
export const mixHex = (a: string, b: string, pct: number): string => hexOf(blend(rgbOf(a), rgbOf(b), pct / 100))
const luminance = (c: Rgb): number => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export const contrast = (a: Rgb, b: Rgb): number => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

/** 글자색을 되도록 덜 바꿔서 모든 배경에서 needs[i] 대비가 되게 한다.
 *  먼저 toward 쪽(밝은 테마는 검정, 어두운 테마는 흰색)으로 섞어 보고, 안 되면 반대쪽, 그래도 안 되면 대비가 가장 나은 끝 색 */
export function readable(fg: Rgb, bgs: readonly Rgb[], needs: readonly number[], toward: Rgb): Rgb {
  const worst = (c: Rgb) => Math.min(...bgs.map((b, i) => contrast(c, b) - needs[i]))
  const away: Rgb = toward[0] ? [0, 0, 0] : [255, 255, 255]
  for (const end of [toward, away])
    for (let step = 0; step <= 50; step++) {
      const c = blend(fg, end, step / 50)
      if (worst(c) >= 0) return c
    }
  return worst(toward) >= worst(away) ? toward : away
}

/** hsl(h s% l%) → #RRGGBB (내 그림에서 뽑은 색조로 색을 만들 때 쓴다) */
export function hslHex(h: number, s: number, l: number): string {
  const [sat, light] = [s / 100, l / 100]
  const a = sat * Math.min(light, 1 - light)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return Math.round(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
  }
  return hexOf([f(0), f(8), f(4)])
}
