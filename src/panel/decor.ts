// 테마의 장식: 화면에 고정된 뒤쪽 층(#lt)과 완료되면 날리는 조각. 목록의 높이·스크롤·누르는 곳은 건드리지 않는다
import { bottomDip, flights } from '../themes'
import { fitHeads, fitTabs } from './list'
import { look } from './look'

let layer: HTMLElement | null = null
/** 지금 층에 넣어 둔 장식 (HTML) */
let layerShown = ''

/** 뒤쪽 층을 지금 모습에 맞춘다 (기본 테마에는 층이 없다).
 *  목록의 끝이 아래 장식의 자리까지 내려왔으면 장식을 그만큼 내리고, 반 넘게 가리면 숨긴다. 그릴 때와 패널 크기가 바뀔 때 부른다 */
export function placeDecor(): void {
  if (look.layer !== layerShown) {
    layerShown = look.layer
    layer?.remove()
    layer = null
    if (layerShown) {
      layer = document.createElement('div')
      layer.id = 'lt'
      layer.setAttribute('aria-hidden', 'true')
      layer.innerHTML = layerShown
      document.body.append(layer)
    }
  }
  if (!layer || !look.room) return
  const body = document.body
  const end = body.getBoundingClientRect().bottom + window.scrollY - parseFloat(getComputedStyle(body).paddingBottom)
  const { dip, hidden } = bottomDip(end, window.innerHeight, look.room)
  layer.style.setProperty('--dip', `${dip}px`)
  layer.classList.toggle('full', hidden)
}
placeDecor() // 목록을 받기 전에도 지난번 테마의 장식이 보이게
window.addEventListener('resize', placeDecor)

/** 조각을 한 번 날린다 (세션이 방금 완료됐을 때). 날릴 조각이 없거나 꺼 둔 테마, 움직임 줄이기, 보이지 않는 패널에서는 날리지 않고,
 *  아직 날리는 중이면 더 날리지 않는다. 조각은 누르는 것을 가로막지 않고(패널 CSS 의 .lt-fall) 다 떨어지면 지운다 */
export function fall(): void {
  if (!look.piece || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('.lt-fall')) return
  for (const f of flights(window.innerWidth, window.innerHeight)) {
    const piece = document.createElement('div')
    piece.className = 'lt-fall'
    piece.style.cssText = `left:${f.left}px;--x:${f.x}px;--y:${f.y}px;--d:${f.seconds}s;--w:${f.wait}s`
    const img = document.createElement('img')
    img.src = look.piece
    img.alt = ''
    piece.append(img)
    piece.addEventListener('animationend', (ev) => {
      if (ev.target === piece) piece.remove()
    })
    document.body.append(piece)
  }
}

// 도트 글꼴을 다 읽으면 글자 폭이 달라진다 → 탭과 묶음 머리 줄·제목 줄을 다시 잰다 (읽지 못하면 보통 글꼴로 재어 둔 그대로다)
document.fonts?.addEventListener('loadingdone', () => {
  fitTabs()
  fitHeads()
})
