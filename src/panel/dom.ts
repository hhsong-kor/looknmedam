// 패널의 뼈대를 화면에 올리고, 요소를 찾고 고쳐 쓰는 도구. 이 파일을 가져다 쓰는 쪽은 뼈대가 이미 있다고 보아도 된다
import { shellHtml } from '../chips'
import { langOf, t } from '../i18n'
import { STYLE } from './style'

/** Orca UI 언어 (en·ko·zh·ja, 그 밖은 영어) */
export const lang = langOf(orca.locale)
export const m = t(lang)
document.documentElement.lang = lang

document.head.insertAdjacentHTML('beforeend', `<style>${STYLE}</style>`)
document.body.innerHTML = shellHtml(lang)
export const $ = (id: string) => document.getElementById(id) as HTMLElement

// 내용이 그대로면 DOM(Document Object Model)을 다시 만들지 않는다. 다시 만들면 그림·애니메이션이 깜빡인다
const drawn = new WeakMap<Element, string>()
export function setHtml(el: Element, html: string): boolean {
  if (drawn.get(el) === html) return false
  el.innerHTML = html
  drawn.set(el, html)
  return true
}

/** HTML 한 덩어리를 요소 하나로 */
export function fromHtml(html: string): Element {
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  return tpl.content.firstElementChild as Element
}
