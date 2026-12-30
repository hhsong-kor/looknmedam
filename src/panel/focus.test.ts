// 다시 그린 뒤 초점을 되살릴 선택자 (화면 없이)
import { assert, test } from 'orca/testing'
import { dataSelector, focusSelector } from './focus'

// Node 에는 CSS 가 없다. 여기서는 따옴표만 막으면 된다
;(globalThis as { CSS?: unknown }).CSS = { escape: (s: string) => s.replace(/["\\]/g, '\\$&') }

const at = (dataset: Record<string, string>, id = '') => focusSelector({ id, dataset })

test('초점 선택자: 설정·탭·접힘 버튼은 data 이름과 값으로, 나머지는 id 로 찾는다', () => {
  assert.equal(at({ filter: 'done' }), '[data-filter="done"]')
  assert.equal(at({ viewColor: '#1098ad' }), '[data-view-color="#1098ad"]') // dataset 이름을 속성 이름으로
  assert.equal(at({ keep: '-1' }), '[data-keep="-1"]')
  assert.equal(at({}, 'setBtn'), '#setBtn')
  assert.equal(at({ filter: '' }, 'x'), '[data-filter=""]') // 빈 값도 그 이름의 버튼이다
  assert.equal(at({}), null)
  assert.equal(focusSelector(null), null)
})

test('초점 선택자: 한 요소에 이름이 둘이면 앞의 것으로 찾고, 모르는 이름은 보지 않는다', () => {
  assert.equal(at({ reopen: 'a', filter: 'all' }), '[data-filter="all"]')
  assert.equal(at({ tip: '설명' }, 'starBtn'), '#starBtn')
})

test('초점 선택자: 값의 따옴표가 선택자를 끊지 않는다', () => {
  assert.equal(dataSelector('open', 'a"b'), '[data-open="a\\"b"]')
})
