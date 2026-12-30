// 책갈피 목록과 그 화면 (순수 함수). 자료는 모두 지어낸 값이다
import { assert, test } from 'orca/testing'
import { DAM } from './characters'
import { chipHtml, esc, shellHtml, tabsHtml } from './chips'
import { artOf, folderArtOf, SIZE_PX, SIZES } from './custom'
import { focusTargets, groupRows, listEntries } from './groups'
import { panelFile, panelSource } from './panel-source'
import { STYLE as PANEL_STYLE } from './panel/style'
import { MESSAGES, t, type Lang } from './i18n'
import { addPin, isPinKey, markRows, MAX_PINS, parsePins, pinnedKeys, pinOf, removePin, withChanges, type Pin, type PinView } from './pins'
import { countByCategory, DEFAULT_ORDER, sortRows, type Category, type Kind, type Row } from './sessions'

const DAY = 86_400_000
const NOW = 100 * DAY
const row = (key: string, state: Row['state'], extra: Partial<Row> = {}): Row => ({
  key, terminalId: key, workspaceId: 'w', workspaceName: 'main', project: '가게', projectId: 'shop', title: `제목 ${key}`, agent: 'claude',
  state, since: NOW - 60_000, dismissed: false, sessionId: `s-${key}`, ...extra
})
const pin = (key: string, extra: Partial<PinView> = {}): PinView => ({
  sessionId: `s-${key}`, agent: 'claude', title: `제목 ${key}`, workspaceId: 'w', workspaceName: 'main', project: '가게', key, ...extra
})
const gone = (key: string, open: PinView['open'], extra: Partial<PinView> = {}): PinView => {
  const { key: _k, ...rest } = pin(key, { open, ...extra })
  return rest
}
type Opts = { filter?: Category; layout?: 'groups' | 'flat'; order?: readonly Kind[]; lang?: Lang; opening?: string; art?: typeof DAM }
const entries = (rows: Row[], pins: readonly PinView[] | null | undefined, o: Opts = {}) => {
  const shown = markRows(rows, pins)
  return listEntries(sortRows(shown, o.order), countByCategory(shown), o.filter ?? 'all', NOW, o.art ?? DAM, o.lang ?? 'ko', o.layout ?? 'groups', { 'p:shop': true }, o.order ?? DEFAULT_ORDER, undefined, pins, o.opening ?? null)
}
const keysOf = (list: { key: string }[]) => list.map((e) => e.key)
const htmlOf = (list: { key: string; html: string }[], key: string) => list.find((e) => e.key === key)?.html ?? ''
const seen = { dismissed: true }

test('책갈피 목록: 꽂은 순서대로 뒤에 붙고, 되돌리면 원래 자리로, 같은 세션은 한 번만', () => {
  const [a, b, c] = ['a', 'b', 'c'].map((k) => pin(k))
  const list = addPin(addPin(addPin([], a), b), c)
  assert.deepEqual(list.map((p) => p.sessionId), ['s-a', 's-b', 's-c'])
  assert.equal(addPin(list, a), list) // 바뀐 것이 없으면 그대로 (저장하지 않는다)
  const less = removePin(list, 's-b')
  assert.deepEqual(less.map((p) => p.sessionId), ['s-a', 's-c'])
  assert.deepEqual(addPin(less, b, 1), list)
  assert.deepEqual(addPin(less, b, 99).map((p) => p.sessionId), ['s-a', 's-c', 's-b'])
  assert.equal(removePin(list, 'nope'), list)
})

test('책갈피 저장값: 모양이 틀린 항목과 겹친 세션은 버리고, 순서는 그대로 두며, 상한까지만 읽는다', () => {
  for (const v of [null, undefined, 'x', { a: 1 }]) assert.deepEqual(parsePins(v), [])
  const good: Pin = { sessionId: 'b', agent: 'codex', title: '나', workspaceId: 'w', workspaceName: 'main', project: '가게' }
  assert.deepEqual(parsePins([good, { sessionId: 'a' }, { sessionId: '' }, 3, null, { ...good, title: '겹침' }, { sessionId: 'c', chat: true, agent: 5 }]), [
    good,
    { sessionId: 'a', agent: null, title: '', workspaceId: null, workspaceName: '' },
    { sessionId: 'c', agent: null, title: '', workspaceId: null, workspaceName: '', chat: true }
  ])
  assert.equal(parsePins(Array.from({ length: MAX_PINS + 5 }, (_, i) => ({ sessionId: `s${i}` }))).length, MAX_PINS)
})

test('책갈피 저장값: 줄에서 만들고, 줄에 아직 없는 이름은 앞서 알던 것을 둔다. undefined 값은 넣지 않는다', () => {
  const was = pinOf(row('a', 'done'), 's-a')
  assert.deepEqual(was, { sessionId: 's-a', agent: 'claude', title: '제목 a', workspaceId: 'w', workspaceName: 'main', project: '가게' })
  assert.deepEqual(pinOf(row('z', 'working', { title: '', project: '', workspaceName: '', agent: null }), 's-a', was), was)
  const chat = pinOf(row('c', 'done', { chat: true, project: undefined }), 's-c')
  assert.equal(chat.chat, true)
  assert.ok(!('project' in chat))
})

test('답을 기다리는 변경: 옛 목록이 와도 방금 꽂거나 뺀 것이 그대로 보인다', () => {
  const list = [pin('a'), pin('b')]
  assert.deepEqual(withChanges(list, new Map([['s-c', { pin: pin('c') }]])).map((p) => p.sessionId), ['s-a', 's-b', 's-c'])
  assert.deepEqual(withChanges(list, new Map([['s-a', { pin: null }]])).map((p) => p.sessionId), ['s-b'])
  assert.deepEqual(withChanges([pin('b')], new Map([['s-a', { pin: pin('a'), at: 0 }]])).map((p) => p.sessionId), ['s-a', 's-b'])
  assert.equal(withChanges(list, new Map()), list)
})

test('책갈피 칸: 내 차례와 폴더 사이에 꽂은 순서로 있고, 상태가 바뀌어도 순서가 그대로다', () => {
  const pins = [pin('c'), pin('a'), pin('b')]
  const at = (a: Row['state'], b: Row['state']) => keysOf(entries([row('a', a), row('b', b), row('c', 'done', seen), row('d', 'working'), row('u', 'blocked')], pins))
  const want = ['turn', 'chip:u', 'marks', 'mark:s-c', 'mark:s-a', 'mark:s-b', 'groups', 'head:p:shop', 'kid:d']
  assert.deepEqual(at('done', 'working'), want)
  assert.deepEqual(at('working', 'done'), want)
  assert.match(htmlOf(entries([row('a', 'done')], pins), 'marks'), /책갈피 <b>3<\/b>/)
})

test('책갈피: 꽂은 세션은 폴더와 폴더 개수에서 빠지고, 위쪽 탭 개수와 다른 탭의 줄·순서는 그대로다', () => {
  const rows = [row('a', 'done'), row('b', 'done'), row('c', 'working')]
  const head = htmlOf(entries(rows, [pin('a')]), 'head:p:shop')
  assert.match(head, /title="완료 1"/)
  assert.match(htmlOf(entries(rows, []), 'head:p:shop'), /title="완료 2"/)
  assert.equal(tabsHtml(countByCategory(markRows(rows, [pin('a')])), 'all', 'ko'), tabsHtml(countByCategory(rows), 'all', 'ko'))
  for (const filter of ['done', 'working', 'waiting'] as const) {
    assert.deepEqual(keysOf(entries(rows, [pin('b')], { filter })), keysOf(entries(rows, [], { filter })), filter)
  }
  // 다른 탭의 칩에는 리본이 달려 있다
  assert.match(htmlOf(entries(rows, [pin('b')], { filter: 'done' }), 'chip:b'), /data-pin="s-b" aria-pressed="true"/)
  // 폴더의 세션이 모두 꽂혔으면 폴더도 없다. 완료 모두 확인은 책갈피 제목 줄로 옮긴다 (누를 곳이 사라지지 않게)
  const all = entries(rows, rows.map((r) => pin(r.key)))
  assert.ok(!keysOf(all).includes('groups'))
  assert.match(htmlOf(all, 'marks'), /id="dismissAll"/)
  assert.ok(!htmlOf(entries(rows, [pin('a')]), 'marks').includes('dismissAll'))
})

test('보고 있는 폴더: 꽂은 세션이 빠져도 그 폴더는 펼친 채로 둔다', () => {
  const rows = [row('a', 'done', { here: true }), row('b', 'done')]
  assert.equal(groupRows(rows, {}, new Set(['a'])).groups[0].open, true)
})

test('책갈피: 승인·멈춤인 동안에는 내 차례의 칩으로만 보이고, 처리되면 꽂은 순서의 제자리로 돌아온다', () => {
  const pins = [pin('a'), pin('b'), pin('c')]
  const at = (b: Row) => entries([row('a', 'working'), b, row('c', 'done')], pins)
  for (const urgent of [row('b', 'blocked'), row('b', 'done', { stopped: true })]) {
    const list = at(urgent)
    assert.deepEqual(keysOf(list), ['turn', 'chip:b', 'marks', 'mark:s-a', 'mark:s-c'])
    assert.match(htmlOf(list, 'marks'), /책갈피 <b>2<\/b>/) // 보이는 줄 수
    assert.equal(list.filter((e) => e.html.includes('data-pin="s-b"')).length, 1)
    assert.match(htmlOf(list, 'chip:b'), /class="rb on"/) // 리본은 내 차례의 칩에 있다
    assert.ok(!htmlOf(list, 'chip:b').includes('data-hide')) // 꽂은 세션에는 × 가 없다
  }
  const back = at(row('b', 'working'))
  assert.deepEqual(keysOf(back), ['marks', 'mark:s-a', 'mark:s-b', 'mark:s-c'])
  assert.match(htmlOf(back, 'marks'), /책갈피 <b>3<\/b>/)
})

test('책갈피: 꽂은 세션이 모두 내 차례에 있으면 칸을 숨긴다. 쓰는 법은 꽂은 것이 하나도 없을 때만 나온다', () => {
  const rows = [row('a', 'blocked'), row('b', 'done', { stopped: true }), row('c', 'done')]
  const list = entries(rows, [pin('a'), pin('b')])
  assert.deepEqual(keysOf(list), ['turn', 'chip:a', 'chip:b', 'groups', 'head:p:shop', 'kid:c'])
  assert.match(htmlOf(list, 'groups'), /id="dismissAll"/)
  assert.deepEqual(keysOf(entries(rows.slice(0, 2), [pin('a'), pin('b')])), ['turn', 'chip:a', 'chip:b'])
  assert.ok(keysOf(entries(rows, [])).includes('marksHint'))
  // 닫힌 책갈피는 내 차례에 있는 것이 아니므로 남는다
  assert.deepEqual(keysOf(entries(rows, [pin('a'), gone('x', 'resume')])).slice(3, 5), ['marks', 'mark:s-x'])
})

test('책갈피 한 줄: 얼굴·이름·프로젝트·상태. 확인한 세션은 확인함 대신 지난 시간을 보인다', () => {
  const line = (r: Row, lang: Lang = 'ko') => htmlOf(entries([r], [pin('a')], { lang }), 'mark:s-a')
  const old = line(row('a', 'done', { ...seen, since: NOW - 9 * DAY }))
  assert.match(old, /data-open="a"/)
  assert.ok(old.includes('제목 a') && old.includes('<span class="mkp">가게</span>') && old.includes('>9일 전<'))
  assert.ok(!old.includes('>확인함<'))
  assert.ok(line(row('a', 'done')).includes('>완료<'))
  assert.ok(line(row('a', 'working')).includes('>작업 중<'))
  assert.ok(line(row('a', 'working', { background: 2 })).includes(esc(MESSAGES.ko.background(2))))
  // 프로젝트가 없으면 워크스페이스 이름
  const none = entries([row('a', 'done', { project: '', projectId: undefined })], [pin('a', { project: undefined })])
  assert.ok(htmlOf(none, 'mark:s-a').includes('<span class="mkp">main</span>'))
  // 제목·프로젝트의 글자는 그대로 넣지 않는다
  assert.ok(!line(row('a', 'done', { title: '<img src=x>' })).includes('<img src=x>'))
})

test('책갈피: 줄이 없으면 할 수 있는 일을 그대로 적는다 (채팅은 이어 열기라고 하지 않는다)', () => {
  const line = (p: PinView, o: Opts = {}) => htmlOf(entries([], [p], o), 'mark:s-a')
  const shut = line(gone('a', 'resume'))
  assert.match(shut, /data-again="s-a"/)
  assert.ok(shut.includes('>이어 열기<') && shut.includes('열려 있지 않음') && shut.includes('제목 a'))
  const chat = line(gone('a', 'workspace', { chat: true }))
  assert.ok(chat.includes('>워크스페이스 열기<') && !chat.includes('이어 열기'))
  assert.ok(line(gone('a', 'opened')).includes('>열림<'))
  assert.ok(line(gone('a', 'checking')).includes('>확인 중…<'))
  assert.ok(line(gone('a', 'none')).includes('>지금 열 수 없음<'))
  assert.match(line(gone('a', 'resume'), { opening: 's-a' }), /여는 중/)
  assert.match(line(gone('a', 'resume'), { opening: 's-a' }), / disabled/)
  // 제목을 모르면 에이전트 이름
  assert.ok(line(gone('a', 'resume', { title: '' })).includes('claude'))
  // 살아 있는 세션이 하나도 없어도 책갈피는 보인다
  assert.deepEqual(keysOf(entries([], [gone('a', 'resume')])), ['marks', 'mark:s-a', 'empty'])
})

test('책갈피가 없으면 쓰는 법 한 줄, 못 읽었으면 그렇다고 알린다. 지원하지 않는 Orca 와 다른 탭에는 아무것도 없다', () => {
  const rows = [row('a', 'done')]
  const none = entries(rows, [])
  assert.deepEqual(keysOf(none), ['marks', 'marksHint', 'groups', 'head:p:shop', 'kid:a'])
  assert.ok(htmlOf(none, 'marksHint').includes('리본을 누르세요'))
  assert.ok(!htmlOf(none, 'marks').includes('<b>'))
  assert.ok(htmlOf(entries(rows, null), 'marksHint').includes('읽지 못했어요'))
  assert.ok(!keysOf(entries(rows, undefined)).includes('marks'))
  assert.ok(!keysOf(entries(rows, [pin('a')], { filter: 'done' })).includes('marks'))
  assert.deepEqual(keysOf(entries([], [])), ['empty']) // 세션이 하나도 없으면 꽂을 것도 없다
})

test('한 목록: 앞쪽의 승인·멈춤 다음에 책갈피, 그다음 나머지. 사용자가 정한 순서는 지킨다', () => {
  const rows = [row('u', 'blocked'), row('x', 'done', { stopped: true }), row('a', 'done'), row('b', 'working'), row('c', 'working')]
  const flat = { layout: 'flat' } as const
  assert.deepEqual(keysOf(entries(rows, [pin('b')], flat)), ['turn', 'chip:u', 'chip:x', 'marks', 'mark:s-b', 'title', 'chip:a', 'chip:c'])
  assert.match(htmlOf(entries(rows, [pin('b')], flat), 'title'), /그 밖의 세션 <b>2<\/b>.*id="dismissAll"/)
  // 완료를 맨 앞에 둔 사람: 승인을 억지로 끌어올리지 않는다
  const order: Kind[] = ['done', 'waiting', 'stopped', 'working', 'idle']
  assert.deepEqual(keysOf(entries(rows, [pin('b')], { ...flat, order })), ['marks', 'mark:s-b', 'title', 'chip:a', 'chip:u', 'chip:x', 'chip:c'])
  // 꽂은 세션이 승인·멈춤이면 어느 순서에서도 칩으로 한 번만 나온다
  assert.deepEqual(keysOf(entries(rows, [pin('b'), pin('u'), pin('x')], flat)), ['turn', 'chip:u', 'chip:x', 'marks', 'mark:s-b', 'title', 'chip:a', 'chip:c'])
  assert.deepEqual(keysOf(entries(rows, [pin('b'), pin('u')], { ...flat, order })), ['marks', 'mark:s-b', 'title', 'chip:a', 'chip:u', 'chip:x', 'chip:c'])
  // 모두 승인·멈춤이면 칸이 없다. 위에 아무 칸도 없으면 제목은 전체다
  assert.deepEqual(keysOf(entries(rows, [pin('u')], flat)), ['turn', 'chip:u', 'chip:x', 'title', 'chip:a', 'chip:b', 'chip:c'])
  const all = entries(rows, [pin('u')], { ...flat, order })
  assert.deepEqual(keysOf(all), ['title', 'chip:a', 'chip:u', 'chip:x', 'chip:b', 'chip:c'])
  assert.match(htmlOf(all, 'title'), /전체 <b>5<\/b>/)
  // 나머지가 없으면 제목도 없고, 완료 모두 확인은 책갈피 제목 줄에 있다
  const only = entries([row('a', 'done')], [pin('a')], flat)
  assert.deepEqual(keysOf(only), ['marks', 'mark:s-a'])
  assert.match(htmlOf(only, 'marks'), /id="dismissAll"/)
  // 책갈피를 지원하지 않는 Orca 에서는 예전 모양 그대로
  assert.deepEqual(keysOf(entries(rows, undefined, flat)), ['title', 'chip:u', 'chip:x', 'chip:a', 'chip:b', 'chip:c'])
})

test('같은 세션이 두 탭에 있으면 한 줄만 책갈피 칸이 맡고, 다른 탭은 폴더에 남는다 (목록에서 사라지지 않게)', () => {
  const rows = [row('a', 'working', { sessionId: 'dup' }), row('b', 'working', { sessionId: 'dup' })]
  const list = entries(rows, [pin('a', { sessionId: 'dup' })])
  assert.deepEqual(keysOf(list), ['marks', 'mark:dup', 'groups', 'head:p:shop', 'kid:b'])
  assert.match(htmlOf(list, 'kid:b'), /data-pin="dup" aria-pressed="true"/)
  assert.deepEqual([...pinnedKeys([pin('a'), gone('b', 'resume')])], ['a'])
})

test('리본: 세션 id 를 아는 칩에만 있고, 꽂은 칩에는 × 가 없다. 직접 넣은 그림이면 자리를 달리한다', () => {
  const chip = (r: Row, art = DAM) => chipHtml(r, NOW, art, 'ko')
  const off = chip(row('a', 'done'))
  assert.match(off, /<button class="rb" type="button" data-pin="s-a" aria-pressed="false" aria-label="책갈피: 제목 a" title="책갈피 꽂기 \(B\)">/)
  assert.ok(off.includes('data-hide'))
  const on = chip({ ...row('a', 'done'), pinned: true })
  assert.match(on, /class="rb on"[^>]*aria-pressed="true"[^>]*title="책갈피 빼기 \(B\)"/)
  assert.ok(!on.includes('data-hide') && on.includes('data-dismiss'))
  assert.ok(!chip(row('a', 'done', { sessionId: undefined })).includes('data-pin'))
  const mine = artOf({ all: 'data:image/png;base64,iVBORw0KGgo=' })
  assert.match(chip(row('a', 'done'), mine), /<span class="art badge"><img [^>]*><button class="rb own"/) // 원본 그림은 그대로 두고 위에 겹친다
  assert.match(htmlOf(entries([row('a', 'done')], [pin('a')], { art: mine }), 'mark:s-a'), /class="rb own on"/)
  // 폴더 속 그림에는 달지 않는다
  assert.ok(!JSON.stringify(folderArtOf({ all: 'data:image/png;base64,iVBORw0KGgo=' })).includes('data-pin'))
})

test('초점: 꽂거나 뺀 뒤에도 그 세션의 리본에, 사라졌으면 가까운 곳에 남는다', () => {
  const rows = [row('a', 'done')]
  assert.deepEqual(focusTargets({ pin: 's-a' }, rows, ['p:shop'], 'all'), [['pin', 's-a'], ['open', 'a'], ['fold', 'p:shop'], ['filter', 'all']])
  assert.deepEqual(focusTargets({ pin: 's-x' }, rows, ['p:shop'], 'all'), [['pin', 's-x'], ['fold', 'p:shop'], ['filter', 'all']])
  // 줄이 내 차례의 칩이 되거나 그 반대여도 같은 이름(open)으로 찾는다
  const urgent = entries([row('a', 'blocked')], [pin('a')])
  assert.match(htmlOf(urgent, 'chip:a'), /data-open="a"/)
  assert.match(htmlOf(entries(rows, [pin('a')]), 'mark:s-a'), /data-open="a"/)
})

test('B 키: 자판 배열과 한글 입력기에서도 알아보고, 조합 키나 누르고 있는 것은 치지 않는다', () => {
  const key = (k: string, code: string, more = {}) => isPinKey({ key: k, code, metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...more })
  assert.ok(key('b', 'KeyB') && key('B', 'KeyB') && key('ㅠ', 'KeyB') && key('b', 'KeyN'))
  assert.ok(!key('x', 'KeyB') && !key('v', 'KeyV') && !key('Enter', 'Enter'))
  for (const more of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { repeat: true }]) assert.ok(!key('b', 'KeyB', more))
})

test('화면 문구: 네 언어 모두 있고, 상한의 개수가 들어 있다', () => {
  for (const lang of Object.keys(MESSAGES) as Lang[]) {
    const m = t(lang)
    for (const s of [m.marks, m.marksHint, m.marksUnread, m.markName('x'), m.markOn, m.markOff, m.marked, m.unmarked, m.undo, m.markFull(30), m.markNoId, m.markFailed, m.unmarkFailed,
      m.markResume, m.markWorkspace, m.markOpened, m.markChecking, m.markNone, m.markNotOpen, m.markOpenFailed, m.others]) assert.ok(s.trim(), lang)
    assert.ok(m.markFull(30).includes('30'), lang)
    assert.ok(shellHtml(lang).includes('<div id="say" role="status"></div>'), lang)
  }
})

// ── 패널 CSS ────────────────────────────────────────────────────────────
const PANEL: string = panelSource()
const STYLE = PANEL_STYLE.replace(/\/\*[\s\S]*?\*\//g, '')
const rule = (selector: string): string =>
  [...STYLE.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((x) => x[1].split(',').map((v) => v.trim()).includes(selector)).map((x) => x[2]).join('')

test('리본 크기와 자리: 여섯 단계에 비례하고, 누르는 곳은 늘 24px 이상이며, 직접 넣은 그림의 상태 표시와 겹치지 않는다', () => {
  const num = (decls: string, name: string) => Number(new RegExp(`${name}:([\\d.]+)`).exec(decls)?.[1])
  const base = rule('.rb')
  const [w, x, y] = [num(base, '--bw'), num(base, '--bx'), num(base, '--by')]
  assert.ok(w > 0 && x > 0 && y > 0)
  assert.match(base, /width:max\(24px, var\(--art, 28px\) \* var\(--bw\)\)/)
  assert.match(base, /height:max\(24px, var\(--art, 28px\) \* var\(--bw\)\)/)
  const [ox, oy] = [num(rule('.rb.own'), '--bx'), num(rule('.rb.own'), '--by')]
  // 동그란 사진의 왼쪽 위 가장자리: 가운데에서 거의 반지름만큼 떨어져 있다
  assert.ok(Math.abs(Math.hypot(0.5 - ox, 0.5 - oy) - 0.5) < 0.06, `${ox} ${oy}`)
  for (const s of SIZES) {
    const art = SIZE_PX[s]
    const badge = Math.round((art * 12) / 28)
    // 상태 표시는 오른쪽 아래 (밖으로 3px). 기울어진 리본의 바깥 원까지 겹치지 않는다
    const [cx, cy] = [art + 3 - badge / 2, art + 3 - badge / 2]
    assert.ok(Math.hypot(cx - ox * art, cy - oy * art) > badge / 2 + (w * art) / 2, s)
  }
})

test('책갈피 줄: 40px 이고, 확인함이어도 흐리지 않으며, 좁으면 프로젝트부터 숨긴다', () => {
  assert.match(rule('.mk'), /height:40px/)
  assert.match(rule('.mk'), /opacity:1/)
  assert.ok(STYLE.indexOf('.mk {') > STYLE.indexOf('.st-idle {')) // 같은 우선순위라 뒤에 와야 이긴다
  assert.match(STYLE, /@media \(max-width: 320px\) \{ \.mkp \{ display:none; \} \}/)
  assert.match(STYLE, /@media \(hover: none\) \{ \.rb:not\(\.on\) \{ opacity:\.45; \} \}/)
  // 줄이 미끄러지는 동작(marks.ts)은 '동작 줄이기'면 하지 않는다. 같은 글자가 날리는 조각(fall.ts)에도 있어 그 파일만 본다
  const marks = panelFile('marks.ts')
  assert.match(marks, /const stillMotion = matchMedia\('\(prefers-reduced-motion: reduce\)'\)/)
  assert.match(marks, /function renderMoving\([^)]*\): void \{\n  if \(stillMotion\.matches\) return render\(\)/)
})
