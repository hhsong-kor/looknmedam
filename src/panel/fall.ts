// 완료되면 날리는 조각 (테마의 '완료되면 ○○ 날리기'). 화면 요소만 다루고 목록·설정 모듈을 부르지 않는다 (가짜 화면으로 테스트한다)
import { flights } from '../themes'

const stillMotion = matchMedia('(prefers-reduced-motion: reduce)')
/** 다 떨어졌다는 신호(animationend)가 오지 않을 때 조각을 지우기까지 더 기다리는 시간 */
const LATE_MS = 500

// 날리는 중에 '동작 줄이기'가 켜지면 날던 조각을 바로 지운다: 패널 CSS 가 조각을 숨겨(display:none) 다 떨어졌다는 신호가 오지 않고,
// 그대로 두면 '동작 줄이기'를 끌 때 처음부터 다시 난다
stillMotion.addEventListener('change', () => {
  if (stillMotion.matches) for (const piece of document.querySelectorAll('.lt-fall')) piece.remove()
})

/** 조각을 한 번 날린다 (세션이 방금 완료됐을 때). src: 날릴 조각의 그림 (조각이 없거나 꺼 둔 테마면 없다).
 *  움직임 줄이기, 보이지 않는 패널에서는 날리지 않고, 아직 날리는 중이면 더 날리지 않는다.
 *  조각은 누르는 것을 가로막지 않고(패널 CSS 의 .lt-fall) 다 떨어지면 지운다.
 *  그 신호가 오지 않아도(숨은 패널, 숨긴 조각) 가장 늦은 조각이 떨어질 시간이 지나면 이번에 띄운 조각을 모두 지운다 */
export function fall(src: string | undefined): void {
  if (!src || document.hidden || stillMotion.matches || document.querySelector('.lt-fall')) return
  const paths = flights(window.innerWidth, window.innerHeight)
  const pieces = paths.map((f) => {
    const piece = document.createElement('div')
    piece.className = 'lt-fall'
    piece.style.cssText = `left:${f.left}px;--x:${f.x}px;--y:${f.y}px;--d:${f.seconds}s;--w:${f.wait}s`
    const img = document.createElement('img')
    img.src = src
    img.alt = ''
    piece.append(img)
    piece.addEventListener('animationend', (ev) => {
      if (ev.target === piece) piece.remove()
    })
    document.body.append(piece)
    return piece
  })
  setTimeout(() => {
    for (const piece of pieces) piece.remove()
  }, Math.max(...paths.map((f) => f.wait + f.seconds)) * 1000 + LATE_MS)
}
