// 테마의 장식: 화면에 고정된 뒤쪽 층(#lt). 목록의 높이·스크롤·누르는 곳은 건드리지 않는다 (완료되면 날리는 조각은 fall.ts)
import { bottomDip } from '../themes'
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

// 도트 글꼴을 다 읽으면 글자 폭이 달라진다 → 탭과 묶음 머리 줄·제목 줄을 다시 잰다 (읽지 못하면 보통 글꼴로 재어 둔 그대로다).
// 탭이 한 줄 늘거나 줄면 목록의 끝도 움직이므로, 그 뒤에 아래 장식의 자리도 다시 잰다 (다음 그리기까지 옛 자리에 남지 않게)
document.fonts?.addEventListener('loadingdone', () => {
  fitTabs()
  fitHeads()
  placeDecor()
})
