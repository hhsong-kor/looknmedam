// 룩앤미담(Looknme Dam) 사이드바 패널 (HTML). 예전 앱의 화면 칩 모양: 캐릭터 + 이름 + 상태, 완료는 초록 테두리, 승인은 주황 깜빡임.
// 칩을 누르면 그 터미널로 이동하고, 완료 칩의 ✓ 는 완료 표시만 지운다.
// 색은 Orca 테마를 따른다: Orca 가 <html> 에 light/dark 클래스를 붙이고 바뀌면 바로 바꿔 준다.
import type { Snapshot } from './protocol'
import { DAM, type Art } from './characters'
import { closedHtml, firstFit, shellHtml, tabsHtml } from './chips'
import type { Closed } from './closed'
import { artOf, containSize, coverCrop, folderArtOf, keepsGif, keepsWhole, DEFAULT_VIEW, isCharacterKey, parseView, pickValue, viewCss, VIEW_COLORS, VIEW_KEY, type View, keyOf, MAX_SAVE_CHARS, parseCustom, parsePrefs, parseSize, PREFS_KEY, MOVING_PX, PICTURE_PX, PICTURE_SLOTS, readSlots, settingsHtml, slotJobs, SIZE_KEY, sizeVars, compactList, stepKeep, type CustomArt, type PictureSlot, type Prefs, PREF_KEYS, TOGGLE_KEYS, type Size } from './custom'
import { fileSizeText, gifDataUrl, isGif, movingWebp, parseGif, type Gif } from './gif'
import { anyOpen, fitCounts, FOLDS_KEY, focusTargets, foldMemory, groupRows, latestRead, LAYOUT_KEY, listEntries, movedHeads, nameFits, parseFolds, parseLayout, patchList, retryRead, settledWithin, SHAPE_CLASSES, tipAbove, type Drawn, type Entry, type Folds, type ListLayout } from './groups'
import { langOf, t } from './i18n'
import { isPinKey, markRows, MAX_PINS, pinnedKeys, pinOf, withChanges, type PinChange, type PinView } from './pins'
import { ISSUE_NEW_URL, issueUrl, osOf, REPO_URL } from './report'
import { CATEGORIES, countByCategory, DEFAULT_ORDER, moveKind, ORDER_KEY, parseOrder, sortRows, type Category, type Counts, type Kind, type Row } from './sessions'
import { releaseUrl, updateHtml } from './update'

/** Orca UI 언어 (en·ko·zh·ja, 그 밖은 영어) */
const lang = langOf(orca.locale)
const m = t(lang)
document.documentElement.lang = lang

const STYLE = `
/* 밝은 테마 (기본): 흰 바탕 위 연한 회색 칩 */
:root {
  --r:8px; --r-in:5px; /* 모서리: 칩·탭 바처럼 바깥 틀은 8px, 그 안의 탭·버튼·알약은 5px */
  --chip:#F1F3F5; --chip-hover:#E9ECEF; --chip-fg:#212529; --muted:#868E96; --chip-border:#E9ECEF; --shadow:0 1px 2px rgba(0,0,0,.06);
  --bar:#F1F3F5; --bar-fg:#495057; --tab-on:#FFFFFF; --tab-on-fg:#212529; --tab-on-shadow:0 1px 2px rgba(0,0,0,.12); --tab-hover:rgba(0,0,0,.05); --pj-bg:rgba(0,0,0,.07); --pj-fg:#495057;
  --wait:#F76707; --wait-fg:#D9480F; --wait-glow:rgba(247,103,7,.28);
  --done:#40C057; --done-fg:#2B8A3E; --work-fg:#4263EB; --idle:#ADB5BD; --stop:#F03E3E; --stop-fg:#C92A2A;
  --ok-bg:rgba(0,0,0,.05); --pv-bg:rgba(247,103,7,.08); --pv-fg:#495057;
  --view:#1098AD; --view-fg:#0C5F6E; --view-mix:20%;
  --cl-open-bg:#E7F5FF; --cl-open-fg:#1971C2;
  --fd:#F2C46D; --fd-back:#D9A445; --fd-line:#8A6322;
}
/* 어두운 테마: 예전 앱처럼 짙은 칩 */
html.dark {
  --view:#3BC9DB; --view-fg:#66D9E8; --view-mix:24%;
  --chip:#2B2D35; --chip-hover:#34363F; --chip-fg:#F1F3F5; --muted:#ADB5BD; --chip-border:#3A3C45; --shadow:0 2px 8px rgba(0,0,0,.25);
  --bar:#2B2D35; --bar-fg:#DEE2E6; --tab-on:#F1F3F5; --tab-on-fg:#1D1F27; --tab-on-shadow:none; --tab-hover:rgba(255,255,255,.08); --pj-bg:rgba(255,255,255,.10); --pj-fg:#DEE2E6;
  --wait:#E8590C; --wait-fg:#FFA94D; --wait-glow:rgba(232,89,12,.35);
  --done:#2F9E44; --done-fg:#8CE99A; --work-fg:#91A7FF; --idle:#868E96; --stop:#E03131; --stop-fg:#FFA8A8;
  --ok-bg:rgba(255,255,255,.08); --pv-bg:rgba(255,169,77,.1); --pv-fg:#CED4DA;
  --cl-open-bg:rgba(116,192,252,.16); --cl-open-fg:#A5D8FF;
  --fd:#D9A84F; --fd-back:#A87A2C; --fd-line:#5E4316;
}
html, body { margin:0; background:var(--orca-background); color:var(--orca-foreground);
  font:12px/1.4 var(--orca-font-sans, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", sans-serif); }
body { padding:10px; box-sizing:border-box; user-select:none; }
/* 탭 여섯 개는 한 줄에 두려 한다. 그려 보고 넘치면 패널이 여백을 줄이고(.tight), 그래도 넘치면 색 점을 숨긴다(.nodot).
   그래도 안 들어가면 넉넉한 여백으로 돌아가 줄을 바꾼다. 글자 수·언어·글꼴·패널 너비가 바뀌어도 다시 잰다 (fitTabs) */
#tabs { display:flex; flex-wrap:wrap; gap:2px; padding:3px; border-radius:var(--r); background:var(--bar); color:var(--bar-fg); margin-bottom:10px; }
.tab { all:unset; display:inline-flex; align-items:center; gap:4px; padding:3px 8px; border-radius:var(--r-in); cursor:pointer; font-size:11px; white-space:nowrap; }
#tabs.tight { gap:1px; } #tabs.tight .tab { gap:3px; padding:3px 6px; } #tabs.nodot .tab i { display:none; }
.tab:hover { background:var(--tab-hover); } .tab.on { background:var(--tab-on); color:var(--tab-on-fg); box-shadow:var(--tab-on-shadow); } .tab.zero { opacity:.45; }
/* 탭 사이가 1px 이어도 포커스 테두리가 옆 탭을 덮지 않게 안쪽에 그린다 */
.tab:focus-visible { outline:2px solid var(--orca-ring, #4263EB); outline-offset:-2px; }
.tab i { width:7px; height:7px; border-radius:50%; background:var(--muted); } .tab b { font-weight:700; }
.t-waiting i { background:var(--wait); } .t-stopped i { background:var(--stop); } .t-done i { background:var(--done); } .t-working i { background:var(--work-fg); } .t-idle i { background:var(--idle); }
#list { display:flex; flex-direction:column; gap:6px; }
.chip { position:relative; display:flex; align-items:center; gap:8px; padding:4px 10px 4px 5px; border-radius:var(--r); background:var(--chip); color:var(--chip-fg);
  border:1.5px solid var(--chip-border); box-shadow:var(--shadow); cursor:pointer; outline:none; }
.chip:hover { background:var(--chip-hover); } .chip { transition:transform .08s, opacity .12s; } .chip:active { transform:scale(.98); }
/* 지금 Orca 에서 보고 있는 워크스페이스의 칩: 배경을 옅게 물들이고 제목 앞에 눈 아이콘. 상태 테두리 색은 그대로 둔다.
   그 가운데 다른 터미널 탭 뒤에 있는 칩(.behind)은 물들임·눈 없이 워크스페이스 이름만 굵은 글씨로 남긴다.
   색(기본 청록)과 진하기는 ⚙ 에서 고르고, #viewStyle 의 규칙(viewCss)이 --view 변수들을 덮는다 */
.eye { flex:none; align-self:center; margin-right:-3px; color:var(--view-fg); } .eye svg { display:block; }
.chip.here:not(.behind) { --chip-here:color-mix(in srgb, var(--chip), var(--view) var(--view-mix)); background:var(--chip-here); }
.chip.here:not(.behind):hover { --chip-here:color-mix(in srgb, var(--chip-hover), var(--view) var(--view-mix)); }
.chip.here:not(.behind) .art.badge::after { box-shadow:0 0 0 1.5px var(--chip-here); } .chip.here:not(.behind) .rm:not(:hover) { background:var(--chip-here); }
/* 물든 배경 위 글자(상태·둘째 줄)의 대비는 고른 색·진하기에 맞춰 #viewStyle 이 칩 안의 글자 변수를 덮어 다른 칩만큼 맞춘다 (viewCss) */
.chip.here .ws { color:var(--view-fg); font-weight:700; }
/* 보고 있는 곳이면 확인함 칩도 흐리게 하지 않는다 (다른 탭 뒤에 있는 것은 다른 확인함 칩처럼 흐리게 둔다) */
.chip.here:not(.behind).st-idle:not(.opening) { opacity:1; }
.chip.opening { opacity:.6; transform:scale(.98); } .chip:focus-visible { outline:2px solid var(--orca-ring, #4263EB); outline-offset:1px; }
/* 캐릭터 크기는 ⚙ 에서 고른다 (--art, 내 그림의 상태 표시는 --badge·--badge-font). 기본은 28px */
.art { flex:none; width:var(--art, 28px); height:var(--art, 28px); align-self:flex-start; margin-top:max(2px, (32px - var(--art, 28px)) / 2); position:relative; } .art > svg { width:100%; height:100%; display:block; }
/* 내 캐릭터: 동그랗게 자른 그림 + 오른쪽 아래 상태 표시 (그림만으로는 상태를 모르니) */
.art > img, .pic img { width:100%; height:100%; display:block; border-radius:50%; object-fit:cover; }
.art.badge::after { position:absolute; right:-3px; bottom:-3px; width:var(--badge, 12px); height:var(--badge, 12px); border-radius:50%; color:#fff; text-align:center;
  font:700 var(--badge-font, 8px)/var(--badge, 12px) -apple-system, sans-serif; box-shadow:0 0 0 1.5px var(--chip); content:''; }
.st-waiting .art.badge::after { content:'!'; background:var(--wait); }
.st-stopped .art.badge::after { content:'■'; background:var(--stop); }
.st-done .art.badge::after { content:'✓'; background:var(--done); }
.st-working .art.badge::after { content:'•'; background:var(--work-fg); }
.st-idle .art.badge::after, .st-bg .art.badge::after { content:'z'; background:var(--idle); }
#set { display:none; margin-bottom:10px; padding:8px 10px 10px; border-radius:var(--r); background:var(--chip); color:var(--chip-fg); border:1px solid var(--chip-border); }
#set.open { display:block; }
/* ⚙ 를 누르면 패널 전체가 설정 화면이 된다: 맨 위 바·탭·목록을 숨기고, 설정은 카드 없이 패널 바탕 위에 바로 그린다.
   #err 는 글자를 띄울 때 style 로 display 를 바꾸므로 !important 로 숨긴다 */
body.set-open #bar, body.set-open #upd, body.set-open #tabs, body.set-open #err, body.set-open #list, body.set-open #closed, body.set-open #say { display:none !important; }
body.set-open #set { margin:0; padding:0; border:0; border-radius:0; background:none; color:inherit; }
.set-head { display:flex; align-items:center; gap:6px; font-size:13px; font-weight:700; }
#set h4 { margin:12px 0 0; font-size:12px; }
#set section + section { border-top:1px solid var(--chip-border); margin-top:12px; }
#set p { margin:2px 0 8px; color:var(--muted); font-size:11px; line-height:1.45; }
.slots { display:grid; grid-template-columns:repeat(auto-fill, minmax(78px, 1fr)); gap:6px; }
.slot { display:flex; flex-direction:column; align-items:center; gap:3px; padding:6px 4px; border-radius:var(--r); border:1.5px dashed var(--idle); }
.slot.own { border:1.5px solid var(--done); } .slot.drag { border-color:var(--orca-ring, #4263EB); background:var(--tab-hover); }
.pic { width:40px; height:40px; } .pic svg { width:100%; height:100%; display:block; }
.lbl { font-size:11px; font-weight:600; text-align:center; }
/* 폴더 속 그림 칸: 여섯 칸 아래. 첫 줄에 폴더에 담긴 미리보기(목록의 폴더와 같은 크기)·이름·고르기와 빼기, 그 아래 줄에 안내 */
.slot.wide { flex-flow:row wrap; align-items:center; gap:4px 8px; margin-top:6px; padding:6px 8px; }
.slot.wide .lbl { flex:1; min-width:0; font-size:12px; text-align:start; }
.slot.wide .acts { flex:none; display:flex; flex-direction:column; align-items:flex-end; gap:2px; }
.slot.wide small { flex-basis:100%; font-size:10.5px; line-height:1.4; color:var(--muted); }
#set button { all:unset; cursor:pointer; font-size:10.5px; padding:2px 6px; border-radius:var(--r-in); color:var(--muted); text-align:center; }
#set button:hover { background:var(--tab-hover); color:var(--chip-fg); }
#set button:focus-visible { outline:2px solid var(--orca-ring, #4263EB); }
#set .clr { color:var(--orca-destructive, #e03131); }
/* ← (목록으로): 24px 동그란 버튼 */
#set #setClose { box-sizing:border-box; width:24px; height:24px; padding:0; border-radius:var(--r-in); line-height:22px; font-size:15px; color:var(--bar-fg); background:var(--bar); }
#set #setClose:hover { background:var(--tab-on); color:var(--tab-on-fg); box-shadow:var(--tab-on-shadow); }
#set button:disabled { opacity:.3; cursor:default; background:none; }
.ord { list-style:none; margin:0; padding:0; display:flex; flex-direction:column; gap:3px; }
.ord li { display:flex; align-items:center; gap:6px; padding:3px 4px 3px 8px; border-radius:var(--r); background:var(--tab-hover); }
.ord li span { flex:1; font-size:12px; }
.ord li i { width:7px; height:7px; border-radius:50%; }
.ord button { font-size:13px !important; width:22px; padding:1px 0 !important; }
/* 캐릭터 크기(다섯)·진하기(셋): 나란히 붙은 버튼, 고른 것만 밝게 */
.sizes { display:flex; gap:2px; margin-top:6px; padding:2px; border-radius:var(--r); background:var(--tab-hover); }
#set .sizes button { flex:1; padding:4px 6px; border-radius:var(--r-in); font-size:11px; color:var(--chip-fg); }
#set .sizes button[aria-pressed="true"] { background:var(--tab-on); color:var(--tab-on-fg); box-shadow:var(--tab-on-shadow); font-weight:600; }
/* 크기는 다섯이라 똑같이 나누지 않고 글자 길이에 맞춰 나눈다 (긴 이름이 두 줄로 꺾이지 않게).
   한 줄에 다 들어가지 않는 좁은 패널에서는 버튼이 다음 줄로 넘어가고, 패널이 옆으로 넘치지 않는다 (#13) */
.sizes.fit { flex-wrap:wrap; } #set .sizes.fit button { flex:1 1 auto; }
/* 고른 버튼만 굵은 글씨라 너비가 달라진다 (영어는 굵은 쪽이, 한글은 띄어 쓴 이름에서 보통 쪽이 조금 넓다).
   모든 버튼이 두 굵기의 너비를 미리 차지해 두어 (보이지 않는 ::before·::after), 크기를 고를 때마다 버튼이 밀리거나 줄바꿈이 바뀌지 않게 한다 */
#set .sizes.fit button::before, #set .sizes.fit button::after { content:attr(data-label); display:block; height:0; overflow:hidden; visibility:hidden; }
#set .sizes.fit button::before { font-weight:400; } #set .sizes.fit button::after { font-weight:600; }
/* 캐릭터 크기 미리보기 (#13): 목록의 칩과 같은 모양·크기라 고르면 바로 보인다. 누르는 곳이 아니라 가리킴·눌림 표시가 없고, 상태 글자도 숨 쉬지 않는다
   (.chip 까지 적어 아래의 .st-working .st 보다 우선순위를 높인다) */
.size-demo { margin-top:8px; pointer-events:none; } .size-demo .chip .st { animation:none; }
/* 보고 있는 워크스페이스 색: 동그란 견본(테마별 색) + 직접 고르기, 미리보기는 보고 있는 칩과 같은 배경·글자색 */
.swatches { display:flex; flex-wrap:wrap; align-items:center; gap:6px; margin-top:2px; }
#set .vsw { box-sizing:border-box; width:20px; height:20px; padding:0; border-radius:50%; background:var(--sw-l); box-shadow:inset 0 0 0 1px rgba(0,0,0,.12); }
html.dark #set .vsw { background:var(--sw-d); box-shadow:inset 0 0 0 1px rgba(255,255,255,.15); }
#set .vsw:hover { background:var(--sw-l); filter:brightness(1.08); } html.dark #set .vsw:hover { background:var(--sw-d); }
#set .vsw[aria-pressed="true"] { outline:2px solid var(--chip-fg); outline-offset:2px; }
.vsw-own { display:inline-flex; align-items:center; gap:4px; padding:1px 8px 1px 2px; border-radius:var(--r-in); background:var(--tab-hover); font-size:11px; color:var(--chip-fg); cursor:pointer; }
.vsw-own.on { outline:2px solid var(--chip-fg); outline-offset:1px; }
.vsw-own input { width:18px; height:18px; padding:0; border:0; border-radius:50%; background:none; cursor:pointer; }
.vsw-own input::-webkit-color-swatch-wrapper { padding:0; } .vsw-own input::-webkit-color-swatch { border:none; border-radius:50%; }
.vsw-own:focus-within { outline:2px solid var(--orca-ring, #4263EB); outline-offset:1px; }
.view-demo { display:flex; align-items:center; gap:5px; margin-top:8px; padding:6px 10px; border-radius:var(--r); background:color-mix(in srgb, var(--chip), var(--view) var(--view-mix)); color:var(--view-fg); font-size:12px; }
.view-demo .eye { margin:0; }
/* 보관·알림 줄. 알림 줄은 줄 전체가 <button> 이라 #set button 의 작은 글자·가운데 정렬에 눌리지 않게 #set .opt 로 우선순위를 높인다 */
#set .opt { box-sizing:border-box; width:100%; display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:var(--r); background:var(--tab-hover); margin-top:4px;
  font-size:12px; text-align:start; color:inherit; }
#set .opt:hover { background:var(--tab-hover); color:inherit; }
#set .tx { flex:1; min-width:0; } #set .tx b { display:block; font-size:12px; font-weight:600; }
#set .tx small { display:block; font-size:10.5px; line-height:1.4; color:var(--muted); }
/* 스위치 모양 (읽는 값은 버튼의 aria-checked): 꺼짐 회색, 켜짐 초록, 손잡이 흰색 */
#set .sw { flex:none; position:relative; width:30px; height:18px; border-radius:9px; background:var(--idle); }
#set .sw::after { content:''; position:absolute; top:2px; left:2px; width:14px; height:14px; border-radius:50%; background:#fff; box-shadow:0 1px 2px rgba(0,0,0,.2); }
#set .opt[aria-checked="true"] .sw { background:var(--done); } #set .opt[aria-checked="true"] .sw::after { left:14px; }
/* 보관 기간: − 숫자 + 일 */
#set .num { flex:none; display:flex; align-items:center; gap:3px; font-size:11px; color:var(--muted); }
#set .num button { width:20px; height:20px; padding:0; border-radius:var(--r-in); line-height:19px; font-size:13px; color:var(--bar-fg); }
#set .num output { min-width:22px; padding:2px 4px; border-radius:var(--r-in); text-align:center; font-size:12px; font-weight:600; color:var(--tab-on-fg); background:var(--tab-on); box-shadow:var(--tab-on-shadow); }
#charErr, #charBusy { font-size:11px; margin-top:6px; white-space:pre-line; } #charErr { color:var(--orca-destructive, #e03131); } #charBusy { color:var(--muted); } #charErr:empty, #charBusy:empty { display:none; }
.sec-foot { display:flex; justify-content:flex-end; margin-top:6px; }
/* 제목 칸(48px)이 들어갈 자리가 없으면(좁은 패널 + 큰 캐릭터) 상태 글자와 버튼이 아래 줄 오른쪽으로 내려간다 (제목이 사라지지 않게) */
.chip { flex-wrap:wrap; row-gap:0; } .body { flex:1 1 48px; min-width:0; display:flex; flex-direction:column; }
.line { display:flex; align-items:baseline; gap:8px; min-width:0; }
.name { font-weight:600; font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; min-width:0; }
.st { flex:none; font-size:12px; line-height:22px; color:var(--muted); }
/* 오른쪽 묶음: 상태 글자 + ✓ + ×. 칩 높이의 가운데에 한 줄로 */
.side { flex:none; align-self:center; display:flex; align-items:center; gap:6px; height:22px; margin-left:auto; padding-left:4px; }
.st-waiting .side { align-self:flex-start; margin-top:3px; }
.sub { display:flex; min-width:0; overflow:hidden; font-size:10.5px; color:var(--muted); white-space:nowrap; }
/* 좁아지면 긴 프로젝트 이름의 앞쪽(끝 10글자 .pt 는 남김) → 워크스페이스·짧은 프로젝트 이름(끝) 순서로 줄인다.
   채팅·시간은 줄이지 않는다 */
.sub .ph { min-width:1.2em; flex:0 1000 auto; overflow:hidden; text-overflow:ellipsis; }
.sub .ph.short { min-width:1.5em; flex:0 1 auto; }
/* 프로젝트 이름은 둥근 배경 (앞쪽 .ph 와 끝 글자 .pt 가 이어져 한 덩어리로 보이게) */
.sub .ph, .sub .pt { background:var(--pj-bg); color:var(--pj-fg); line-height:15px; }
.sub .ph { padding-left:5px; border-radius:var(--r-in) 0 0 var(--r-in); }
.sub .pt { padding-right:5px; border-radius:0 var(--r-in) var(--r-in) 0; }
.sub .ph.short { padding-right:5px; border-radius:var(--r-in); }
.sub .pt, .sub .rest, .sub .sep { flex:none; }
.sub .sep { margin:0 3px; opacity:.7; }
.sub .ws { min-width:1.5em; flex:0 1 auto; overflow:hidden; text-overflow:ellipsis; }
/* 화면 낭독기에만 읽히는 글자: 자리를 차지하지 않아 둘째 줄의 줄임에 끼어들지 않는다 */
.sr { position:absolute; width:1px; height:1px; margin:-1px; padding:0; border:0; overflow:hidden; clip:rect(0 0 0 0); clip-path:inset(50%); white-space:nowrap; }
.pv { display:flex; flex-direction:column; margin:4px 0 2px; padding:4px 6px; border-radius:var(--r-in); background:var(--pv-bg); color:var(--pv-fg);
  font:10.5px/1.35 var(--orca-font-mono, ui-monospace, Menlo, monospace); }
.pv span { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.st-waiting { border-color:var(--wait); animation:pulse 1.4s ease-in-out infinite; } .st-waiting .st { color:var(--wait-fg); font-weight:700; }
.st-done { border-color:var(--done); } .st-done .st { color:var(--done-fg); }
.st-stopped { border-color:var(--stop); } .st-stopped .st { color:var(--stop-fg); font-weight:700; }
.st-working .st { color:var(--work-fg); display:inline-block; transform-origin:right center; animation:breathe 1.8s ease-in-out infinite; } /* 작업 중 글자가 숨 쉬듯 밝기·크기가 바뀐다 (#8) */
.st-bg .st { color:var(--muted); }
.st-idle { opacity:.7; }
.ok { all:unset; flex:none; width:22px; height:22px; border-radius:var(--r-in); text-align:center; line-height:22px; color:var(--done-fg);
  background:var(--ok-bg); cursor:pointer; font-size:12px; } .ok:hover { background:var(--done); color:#fff; }
/* 멈춤 칩의 ✓ 는 완료 색(초록)으로 칠하지 않는다: 빨간 '멈춤' 글자 옆의 초록 ✓ 가 완료 표시로 읽혔다 (#14).
   상태는 왼쪽 그림의 표시·테두리·상태 글자가 알리고 ✓ 는 누르는 버튼이므로, 맨 위 바의 버튼 글자와 같은 무채색으로 그린다.
   --pj-fg 를 쓰는 까닭: 그 무채색(--bar-fg)과 값이 같으면서, 보고 있는 칩의 물든 배경에서도 대비가 맞춰지는 칩 글자 변수다 (custom.ts 의 CHIP_TEXT).
   마우스를 올리면 두 색을 뒤집는다: 배경이 그 무채색, 글자가 칩 배경색 (보고 있는 칩이면 물든 배경 --chip-here. --pj-fg 는 그 배경에 맞춰진 색이라 --chip 과는 대비가 안 날 수 있다).
   빨강은 쓰지 않는다 (지우는 버튼처럼 보이고, 적록 색각에서는 완료의 초록과 구별하기 어려울 수 있다) */
.st-stopped .ok { color:var(--pj-fg); } .st-stopped .ok:hover { background:var(--pj-fg); color:var(--chip-here, var(--chip)); }
.ok:focus-visible, .rm:focus-visible { outline:2px solid var(--orca-ring, #4263EB); }
/* × 는 자리를 차지하지 않게 칩 오른쪽 위 모서리에 띄운다 (✓·상태 글자가 오른쪽 끝에 붙도록) */
.rm { all:unset; position:absolute; top:-6px; right:-4px; width:18px; height:18px; border-radius:50%; text-align:center; line-height:17px;
  color:var(--muted); background:var(--chip); box-shadow:0 0 0 1px var(--ok-bg); cursor:pointer; font-size:12px; opacity:0; } .chip:hover .rm, .rm:focus-visible { opacity:1; }
.rm:hover { background:var(--ok-bg); color:var(--chip-fg); }
@media (hover: none) { .rm { opacity:1; } }
/* 책갈피 리본 (src/pins.ts): 캐릭터 그림 위에 겹치는 버튼. 크기는 캐릭터에 비례하고(--bw), 누르는 곳은 늘 24px 이상이다.
   자리(--bx·--by)는 그림 너비에 대한 리본 가운데의 위치: 담이는 머리 왼쪽, 직접 넣은 동그란 그림은 왼쪽 위 가장자리 (오른쪽 아래의 상태 표시와 반대쪽).
   꽂지 않은 리본은 칩에 커서나 키보드 초점이 왔을 때만 흐리게 보이고, 커서가 없는 터치 환경에서는 늘 흐리게 보인다 */
.rb { all:unset; --bw:.48; --bx:.27; --by:.42; position:absolute; z-index:1; display:grid; place-items:center; width:max(24px, var(--art, 28px) * var(--bw)); height:max(24px, var(--art, 28px) * var(--bw));
  left:calc(var(--rx, 0px) + var(--art, 28px) * var(--bx)); top:calc(var(--ry, 0px) + var(--art, 28px) * var(--by)); translate:-50% -50%; cursor:pointer; border-radius:var(--r-in); }
.rb.own { --bx:.16; --by:.16; }
.rb i { display:block; width:calc(var(--art, 28px) * var(--bw)); } .rb svg { display:block; width:100%; height:auto; overflow:visible; transform:rotate(-20deg); filter:drop-shadow(0 .5px .5px rgba(0,0,0,.35)); }
.rb:hover svg { transform:rotate(-20deg) scale(1.15); }
.rb:focus-visible { outline:2px solid var(--orca-ring, #4263EB); outline-offset:-2px; }
.rb:not(.on) { opacity:0; } .chip:hover .rb:not(.on), .chip:focus-visible .rb:not(.on), .chip:focus-within .rb:not(.on) { opacity:.45; }
.chip .rb:not(.on):hover, .chip .rb:not(.on):focus-visible { opacity:1; }
@media (hover: none) { .rb:not(.on) { opacity:.45; } }
@media (forced-colors: active) { .rb svg { forced-color-adjust:none; } }
/* 책갈피 칸: 한 세션이 한 줄(40px)이고 줄끼리 붙어 한 덩어리로 보인다 (#list 의 gap 을 되돌린다). 얼굴 크기는 캐릭터 크기 설정과 상관없이 30px 이다 */
.mk { --art:30px; --badge:13px; --badge-font:9px; --rx:8px; --ry:5px; position:relative; box-sizing:border-box; display:flex; height:40px; opacity:1; animation:none; background:var(--chip); color:var(--chip-fg); border-radius:var(--r) var(--r) 0 0; }
.mk + .mk { margin-top:-6px; border-radius:0; } .compact .mk + .mk { margin-top:-4px; }
.mk:not(:has(+ .mk)) { border-bottom-left-radius:var(--r); border-bottom-right-radius:var(--r); }
.mk + .mk::before { content:''; position:absolute; z-index:1; top:0; left:45px; right:10px; height:1px; background:var(--idle); opacity:.3; pointer-events:none; }
.mkb { all:unset; box-sizing:border-box; flex:1; min-width:0; display:flex; align-items:center; gap:7px; padding:0 10px 0 8px; cursor:pointer; }
.mk:has(.mkb:hover:enabled) { background:var(--chip-hover); } .mkb:focus-visible { outline:2px solid var(--orca-ring, #4263EB); outline-offset:-2px; border-radius:var(--r-in); } .mkb:disabled { cursor:default; } .mkb.opening { opacity:.6; }
.mk .art { align-self:center; margin:0; }
.mkn { flex:0 1 auto; min-width:4em; font-size:13px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.mkp { flex:0 50 auto; min-width:0; font-size:11px; color:var(--bar-fg); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
@media (max-width: 320px) { .mkp { display:none; } }
.mks { flex:none; margin-left:auto; font-size:11.5px; color:var(--bar-fg); }
.mk.st-done .mks { color:var(--done-fg); font-weight:600; } .mk.st-working .mks { color:var(--work-fg); } .mk .again { color:var(--cl-open-fg); font-weight:600; }
/* 탭이 닫힌 줄은 얼굴만 흐리게 (글자는 그대로 읽히게). */
.shut .art > * { opacity:.45; } .shut .mkn { font-weight:400; }
.mk-hint { padding:9px 12px; border-radius:var(--r); background:var(--chip); font-size:11.5px; line-height:1.45; color:var(--bar-fg); }
/* 꽂거나 뺀 뒤의 짧은 안내 (say): 패널 아래쪽에 떠서 목록을 밀지 않는다 */
#say { position:fixed; z-index:3; left:10px; right:10px; bottom:10px; display:flex; align-items:center; gap:10px; padding:8px 12px; border-radius:var(--r); background:var(--chip-fg); color:var(--orca-background); font-size:12px; box-shadow:0 2px 10px rgba(0,0,0,.25); }
#say:empty { display:none; } #say span { flex:1; min-width:0; }
#say button { all:unset; flex:none; padding:4px 6px; margin:-4px -6px; border-radius:var(--r-in); font-weight:700; text-decoration:underline; text-underline-offset:2px; cursor:pointer; } #say button:focus-visible { outline:2px solid currentColor; }
.empty { padding:18px 8px; text-align:center; color:var(--orca-muted-foreground, #868e96); line-height:1.6; }
/* 폴더로 묶은 목록 (src/groups.ts): 칸 제목, 묶음 머리 줄(버튼), 들여 쓴 칩. 줄은 모두 #list 의 바로 아래 자식이다 */
.sec { position:relative; display:flex; align-items:center; gap:6px; padding:4px 4px 0; font-size:11px; color:var(--muted); white-space:nowrap; }
.sec > span { margin-right:auto; }
.sec button { all:unset; padding:2px 6px; border-radius:var(--r-in); cursor:pointer; } .sec button:hover { background:var(--tab-hover); }
/* ✓✓ 완료 모두 확인: 한 줄에 안 들어가면 짧은 글자(.short), 그래도 안 되면 그림만(.icon) 남긴다. 패널이 재어 고른다 (fitTitles) */
#dismissAll { display:inline-flex; align-items:center; gap:3px; color:var(--done-fg); font-weight:600; }
#dismissAll svg { width:13px; height:13px; }
.sec:not(.short) .short, .sec.short .full, .sec.icon .full { display:none; }
/* 묶음 머리 줄: 폴더 그림 + 이름 + 상태 알약. 높이는 폴더(23px)와 위아래 여백이 정하고(27px) 캐릭터를 크게 해도 커지지 않는다 (목록이 다시 길어지지 않게). 작게에서만 준다 (아래 .compact).
   접힌 묶음이 이어지면 줄 사이를 3px 로 좁힌다 (#list 의 gap 6px 에서 3px 를 뺀다) */
.gh { all:unset; position:relative; box-sizing:border-box; width:100%; display:flex; align-items:center; gap:7px; padding:2px 8px 2px 5px; border-radius:var(--r-in); cursor:pointer; }
.gh + .gh { margin-top:-3px; }
/* 묶음 줄 사이의 가는 선: 줄에 테두리가 없어 이름들만 떠 보이지 않게, 줄과 줄 사이 틈의 가운데에 긋는다. 폴더는 건너뛰고 이름이 시작하는 곳(5 + 26 + 7px)부터
   알약의 오른쪽 끝까지. 앞에 다른 묶음 줄이나 펼친 묶음의 칩이 있을 때만 긋고(칸 제목 바로 아래의 첫 줄 위에는 없다), 줄 높이와 줄 사이는 그대로다 */
.gh + .gh::before, .kid + .gh::before { content:''; position:absolute; left:38px; right:8px; top:-2px; height:1px; background:var(--chip-border); pointer-events:none; }
.kid + .gh::before { top:-3px; }
.gh:hover { background:var(--tab-hover); } .gh:focus-visible, .sec button:focus-visible { outline:2px solid var(--orca-ring, #4263EB); outline-offset:-1px; }
/* 폴더 (src/groups.ts 의 folderHtml): 뒷판(.bk) 위에 그림(.fa), 그 위에 앞판(.fr). 접기 화살표를 대신한다:
   펼치면 앞판이 앞으로 열리고 그림이 조금 올라온다. 틀은 늘 같고 사이의 그림만 바뀐다 */
.fo { flex:none; position:relative; width:26px; height:23px; }
.fo > * { position:absolute; }
.fo .bk { left:1px; top:6px; width:24px; height:17px; }
.fo .fa { left:5px; top:0; width:16px; height:16px; transition:transform .16s; }
.fo .fr { left:1px; top:14px; width:24px; height:9px; transform-origin:50% 100%; transition:transform .16s; }
.fa svg, .fa img { display:block; width:100%; height:100%; }
/* 직접 넣은 그림은 자르지 않는다: 얼굴이 어디 있는지 모르니 그림 전체를 줄여서 넣는다. 자리는 앞판(.fr, 위에서 14px 부터)에 가리지 않는
   높이까지만이고 그 아래에 맞춘다: 가로로 긴 그림도 앞판 뒤로 사라지지 않고 앞판 바로 위에 통째로 보인다 (설정 화면의 미리보기도 같다).
   앞판보다 1px 위에서 끝난다: 1px 보다 얇게 줄어든 그림은 화면 픽셀에 맞추느라 한 줄 아래에 그려질 수 있는데, 거기가 앞판의 윗선이면 안 된다 */
.fo .fa.own { height:13px; }
.fa.own img { object-fit:contain; object-position:50% 100%; }
.gh:hover .fa { transform:translateY(-1px); }
.gh[aria-expanded="true"] .fa { transform:translateY(-2px); }
.gh[aria-expanded="true"] .fr { transform:scaleY(.72) skewX(-8deg); }
/* 폴더 오른쪽: 이름과 상태 개수 */
.gx { flex:1; min-width:0; display:flex; align-items:center; gap:0 6px; }
.gn { flex:1; min-width:0; display:flex; font-size:12.5px; white-space:nowrap; }
.gw { flex:0 1 auto; min-width:2em; overflow:hidden; text-overflow:ellipsis; } .gh.here .gw { color:var(--view-fg); }
/* 상태 알약: 상태 글자와 개수 ("작업 중 2"), 사용자 순서. 색 점(<i>)은 알약일 때 숨긴다 */
.gc { flex:none; margin-left:auto; display:flex; gap:4px; font-size:11px; color:var(--muted); }
.gc > span { display:inline-flex; align-items:center; gap:3px; padding:1px 8px; border-radius:var(--r-in); font-weight:600; white-space:nowrap; color:var(--pf, var(--muted)); background:color-mix(in srgb, var(--pc, var(--idle)) 16%, transparent); }
.gc i { display:none; width:7px; height:7px; border-radius:50%; }
.gc .t-waiting { --pc:var(--wait); --pf:var(--wait-fg); } .gc .t-stopped { --pc:var(--stop); --pf:var(--stop-fg); } .gc .t-done { --pc:var(--done); --pf:var(--done-fg); } .gc .t-working { --pc:var(--work-fg); --pf:var(--work-fg); }
/* 이름이 먼저다: 알약을 둔 채로는 이름이 잘리는 줄을 패널이 재어 (fitHeads) 색 점과 숫자로 줄이고(.dots),
   그래도 잘리면 이름을 자기 칸 안에서 줄바꿈한다(.wrap: 그 줄만 높아진다). 개수는 늘 이름 옆에 있다.
   상태 글자는 화면에서만 뺀다 (화면 낭독기에는 남는다) */
/* 점으로 줄인 줄은 사이도 좁힌다: 240px 패널에서 열다섯 글자 이름(looknmedam-orca)이 개수 셋 옆에 한 줄로 들어간다 */
.gh.dots .gx { column-gap:4px; } .gh.dots .gc { gap:5px; }
.gh.dots .gc > span { gap:2px; padding:0; border-radius:0; background:none; font-weight:400; color:inherit; }
.gh.dots .gc i { display:block; }
.gh.dots .gl { position:absolute; width:1px; height:1px; margin:-1px; overflow:hidden; clip:rect(0 0 0 0); clip-path:inset(50%); white-space:nowrap; }
.gh.wrap .gw { white-space:normal; overflow-wrap:anywhere; }
/* 들여 쓴 칩: 왼쪽 선은 폴더 가운데에서 내려오고, 끊기지 않게 줄 사이 간격(#list 의 gap 6px)까지 덮는다 */
.kid { margin:-6px 0 0 17px; padding:6px 0 0 10px; border-left:1.5px solid var(--chip-border); }
/* 폴더 안의 둘째 줄: 이름에 3em 도 안 남으면 채팅·시간을 다음 줄로 보낸다 (좁은 패널 + 아주 큰 캐릭터에서도 둘 다 읽히게).
   자리가 있으면 이름은 제 길이까지 늘어나고 줄은 하나다 */
.kid .sub { flex-wrap:wrap; } .kid .ws { flex:1 1 3em; max-width:max-content; } .kid .rest { flex:0 1 auto; white-space:normal; }
/* 캐릭터 크기 '작게': 폴더 그림과 칩의 위아래 여백도 줄여 목록을 짧게 한다 (src/custom.ts 의 compactList). 글자 크기는 그대로다.
   폴더 줄은 누르는 높이의 최소인 24px(폴더 18 + 여백 3·3). 선과 들여쓰기는 작은 폴더(20px)에 맞춘다 */
.compact #list { gap:4px; } .compact .chip { padding-top:1px; padding-bottom:1px; }
.compact .gh { padding:3px 8px 3px 5px; } .compact .gh + .gh { margin-top:-1px; }
.compact .gh + .gh::before, .compact .kid + .gh::before { left:32px; top:-2px; }
.compact .fo { width:20px; height:18px; }
.compact .fo .bk { top:5px; width:18px; height:13px; }
.compact .fo .fa { left:4px; width:12px; height:12px; } .compact .fo .fa.own { height:10px; }
.compact .fo .fr { top:11px; width:18px; height:7px; }
.compact .kid { margin-top:-4px; margin-left:14px; padding-top:4px; }
@media (max-width: 240px) { .kid, .compact .kid { margin-left:2px; padding-left:6px; } } /* 아주 좁으면 덜 들여 쓴다 (큰 캐릭터 + 긴 상태 글자가 넘치지 않게) */
/* 맨 위 바 (⚙·의견·별): 배경 없이 그림 버튼만 왼쪽에 두고 탭 바에 붙인다. 0.23 까지는 패널 맨 아래에 있었다 (뼈대는 src/chips.ts 의 shellHtml) */
#bar { position:relative; display:flex; align-items:center; gap:2px; margin-bottom:2px; padding:0 1px; }
#bar button { all:unset; box-sizing:border-box; display:inline-flex; white-space:nowrap; align-items:center; justify-content:center; height:24px; line-height:1; cursor:pointer; padding:0 6px; border-radius:var(--r-in); color:var(--bar-fg); font-size:11px; } /* 너비 26px (눌러지는 곳 24px 이상) */
#bar button svg { display:block; }
#bar button:hover { background:var(--tab-hover); }
#bar button:focus-visible { outline:2px solid var(--orca-ring, #4263EB); }
/* 아이콘 설명 (버튼의 data-tip): 커서를 올리거나 키보드 초점이 오면 기다리지 않고 바로 뜬다. 바 아래쪽에, 업데이트 소식·탭·목록 위에 겹쳐 그린다.
   버튼이 아니라 줄을 기준으로 놓아 좁은 패널에서도 밖으로 나가지 않는다: 바의 아이콘은 바의 왼쪽 끝, 목록 제목 줄의 ✓✓ 는 그 줄의 오른쪽 끝에 맞추고, 줄보다 길면 줄을 바꾼다 */
#bar button:hover::after, #bar button:focus-visible::after, #dismissAll:hover::after, #dismissAll:focus-visible::after { content:attr(data-tip); position:absolute; z-index:2; top:calc(100% + 4px); left:0; max-width:100%; box-sizing:border-box; padding:5px 9px; border-radius:var(--r); background:var(--chip-fg); color:var(--orca-background); font-size:11px; line-height:1.35; white-space:normal; pointer-events:none; }
#list #dismissAll::after { left:auto; right:0; font-weight:400; }
#list #dismissAll.up::after { top:auto; bottom:calc(100% + 4px); } /* 보이는 영역 아래쪽에 자리가 없을 때 (placeTip) */
/* 커서가 한 버튼 위에 있으면 키보드 초점이 있는 다른 버튼의 설명은 숨긴다 (같은 자리에 두 개가 겹쳐 뜨지 않게) */
#bar:has(button:hover) button:focus-visible:not(:hover)::after { content:none; }
/* 설정 화면에서 마우스로 돌아온 직후에는 ⚙ 의 커서 설명을 쉰다 (restGearTip). 키보드 초점의 설명은 그대로 뜬다 */
#bar #setBtn.rest:hover:not(:focus-visible)::after { content:none; }
/* 업데이트 소식 한 줄 (src/update.ts): 바와 탭 사이, '다시 열기'와 같은 파란 계열. 좁으면 문구 끝이 … 로 줄고 링크·× 는 남는다 */
.upd { display:flex; align-items:center; gap:6px; margin:0 0 6px; padding:5px 4px 5px 9px; border-radius:var(--r); background:var(--cl-open-bg); color:var(--cl-open-fg); font-size:11.5px; }
.upd svg { flex:none; }
.upd .t { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.upd .t b { font-weight:700; }
#updGo { all:unset; cursor:pointer; flex:none; font-weight:600; text-decoration:underline; text-underline-offset:2px; white-space:nowrap; border-radius:var(--r-in); }
#updX { all:unset; cursor:pointer; flex:none; width:20px; height:20px; border-radius:50%; text-align:center; line-height:20px; font-size:14px; }
#updX:hover { background:var(--tab-hover); }
#updGo:focus-visible, #updX:focus-visible { outline:2px solid var(--orca-ring, #4263EB); outline-offset:1px; }
#err { display:none; color:var(--orca-destructive, #e03131); padding:8px 2px; }
/* 목록 아래 '최근에 닫은 세션' 칸: 점선으로 나눈 접히는 묶음. 줄은 (제목 / 워크스페이스·시간) · 다시 열기 · × */
#closed:empty { display:none; }
.cl-sec { margin-top:10px; padding-top:6px; border-top:1px dashed var(--chip-border); }
.cl-head { all:unset; box-sizing:border-box; width:100%; display:flex; align-items:center; gap:4px; padding:3px 6px; border-radius:var(--r); font-size:11.5px; color:var(--bar-fg); cursor:pointer; }
.cl-head:hover { background:var(--tab-hover); } .cl-head b { font-weight:700; } .cl-grow { flex:1; }
.cl-head:focus-visible, .cl-open:focus-visible, .cl-rm:focus-visible { outline:2px solid var(--orca-ring, #4263EB); outline-offset:-2px; }
.cl-caret { font-size:12px; transition:transform .12s; } .cl-head[aria-expanded="false"] .cl-caret { transform:rotate(-90deg); }
.cl-list { display:flex; flex-direction:column; margin-top:2px; }
.cl-row { display:flex; align-items:center; gap:6px; min-width:0; padding:4px 2px 4px 8px; border-radius:var(--r); }
.cl-row + .cl-row { border-top:1px solid var(--chip-border); } .cl-row.opening { opacity:.6; }
/* 제목 아래 줄에 워크스페이스·시간 (좁은 사이드바에서도 둘 다 보이게, 위 칩과 같은 두 줄) */
.cl-body { flex:1; min-width:0; display:flex; flex-direction:column; }
.cl-name { font-size:12px; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.cl-sub { font-size:10.5px; color:var(--muted); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.cl-fail { color:var(--orca-destructive, #e03131); }
.cl-empty { padding:3px 8px 4px; font-size:10.5px; color:var(--muted); line-height:1.4; }
.cl-open { all:unset; flex:none; font-size:11px; padding:2px 8px; border-radius:var(--r-in); background:var(--cl-open-bg); color:var(--cl-open-fg); font-weight:600; white-space:nowrap; cursor:pointer; }
.cl-open:hover { filter:brightness(.96); } .cl-open:disabled { cursor:default; filter:none; }
.cl-rm { all:unset; flex:none; width:18px; height:18px; border-radius:50%; text-align:center; line-height:17px; color:var(--muted); font-size:12px; cursor:pointer; }
.cl-rm:hover { background:var(--ok-bg); color:var(--chip-fg); }
@keyframes pulse { 0%,100% { box-shadow:var(--shadow); } 50% { box-shadow:0 0 0 3px var(--wait-glow), var(--shadow); } }
@keyframes breathe { 0%,100% { opacity:1; transform:scale(1); } 50% { opacity:.45; transform:scale(.9); } }
/* 움직임 줄이기: 깜빡임·숨쉬기를 멈추고, 폴더는 움직이지 않고 모양만 바뀐다 */
@media (prefers-reduced-motion: reduce) { .st-waiting, .st-working .st { animation:none; } .fo .fa, .fo .fr { transition:none; } }
`

const FILTER_KEY = 'looknmedam.filter'
/** 워커에 '패널 살아 있음'을 알리는 간격 (워커의 PANEL_STALE_MS 보다 충분히 짧게) */
const ALIVE_MS = 3_000
/** 목록을 못 읽었을 때 다시 읽기까지 */
const RETRY_MS = 3_000
const EMPTY: Counts = { all: 0, waiting: 0, stopped: 0, done: 0, working: 0, idle: 0 }

let rows: Row[] = []
/** 책갈피 (꽂은 순서). 못 읽었으면 null, 쓸 수 없는 Orca 면 undefined. 워커가 준 것(serverPins)에 답을 기다리는 변경(pinChanges)을 얹은 것이다 */
let pins: readonly PinView[] | null | undefined
let serverPins: readonly PinView[] | null | undefined
const pinChanges = new Map<string, PinChange>()
/** 지금 이어 여는 책갈피의 세션 */
let openingPin: string | null = null
const usePins = (): void => {
  pins = serverPins && withChanges(serverPins, pinChanges)
  rows = markRows(rows, pins)
}
/** 사용자가 올린 그림 (없으면 담이) */
let custom: CustomArt | null = null
let art: Art = DAM
/** 묶음 머리 줄의 폴더에 넣을 그림 (폴더 속 그림 → 내 캐릭터 → 담이 얼굴) */
let folder: Art = folderArtOf(null)
let setOpen = false
/** 설정 화면을 열 때의 목록 스크롤 위치 (닫으면 되돌린다) */
let setScroll = 0
/** 보관·알림 (워커가 플러그인 저장소에 둔 값). 워커에서 한 번도 못 읽으면 null 이고, 설정 화면에서 그 두 부분만 빠진다 */
let prefs: Prefs | null = null
/** 분류 순서 (사용자가 ⚙ 에서 바꿈) */
let order: Kind[] = [...DEFAULT_ORDER]
/** 칩의 캐릭터 크기 (사용자가 ⚙ 에서 고름). 저장소를 읽기 전에도 지난번 크기로 그리도록 localStorage 에도 둔다 */
const SIZE_LOCAL_KEY = 'looknmedam.size'
let size: Size = 'normal'
try {
  size = parseSize(localStorage.getItem(SIZE_LOCAL_KEY))
} catch {}
const applySize = () => {
  for (const [name, value] of Object.entries(sizeVars(size))) document.documentElement.style.setProperty(name, value)
  document.documentElement.classList.toggle('compact', compactList(size))
}
applySize()
/** 보고 있는 워크스페이스 색 (#7, 사용자가 ⚙ 에서 고름). 크기처럼 저장소를 읽기 전에도 지난번 색으로 그리도록 localStorage 에도 둔다.
 *  테마별 규칙(viewCss)을 본 스타일 뒤의 <style> 에 넣는다 → Orca 테마를 바꾸면 CSS 가 바로 따른다 */
const VIEW_LOCAL_KEY = 'looknmedam.view'
let view: View = { ...DEFAULT_VIEW }
try {
  view = parseView(JSON.parse(localStorage.getItem(VIEW_LOCAL_KEY) ?? 'null'))
} catch {}
const viewStyle = document.createElement('style')
viewStyle.id = 'viewStyle'
const applyView = (v: View = view) => {
  viewStyle.textContent = viewCss(v)
}
applyView()
/** 이 패널이 색을 바꿀 때마다 늘린다. 그 전에 시작한 저장소 읽기(loadView)는 끝나도 버린다 */
let viewGen = 0
/** 직접 고르기 창에서 색을 끄다가 멈추면 저장하는 타이머 */
let viewSaveTimer: ReturnType<typeof setTimeout> | undefined
const VIEW_SAVE_MS = 600
/** 목록 모양 (사용자가 ⚙ 에서 고름)과 직접 접거나 펼친 묶음. 크기처럼 저장소를 읽기 전에도 지난번 모양으로 그리도록 localStorage 에도 둔다 */
const LAYOUT_LOCAL_KEY = 'looknmedam.layout'
const FOLDS_LOCAL_KEY = 'looknmedam.folds'
let layout: ListLayout = 'groups'
/** 목록을 그려도 되는가. 지난번 모양을 모르면 처음 한 번만 저장소 읽기를 기다린다 (한 목록을 고른 사람에게 묶음이 번쩍이지 않게) */
let layoutReady = false
const LAYOUT_WAIT_MS = 500
let folds: Folds = {}
try {
  const known = localStorage.getItem(LAYOUT_LOCAL_KEY)
  layout = parseLayout(known)
  layoutReady = known !== null
  folds = parseFolds(JSON.parse(localStorage.getItem(FOLDS_LOCAL_KEY) ?? 'null'))
} catch {}
let counts: Counts = EMPTY
let loaded = false
/** 최근에 닫은 세션 (옛 Orca 라 워커가 보내지 않으면 undefined → 칸을 그리지 않는다) */
let closed: Closed[] | undefined
/** 업데이트 소식을 띄울 버전 (워커가 정한다). 없으면 줄을 그리지 않는다 */
let update: string | undefined
/** 이 패널에서 닫은 버전: 닫기 전에 만들어진 목록이 늦게 와도 다시 띄우지 않는다 */
let dismissedUpdate: string | undefined
/** 칸을 펼쳤는지 (기본 펼침). 패널을 다시 열어도 남게 localStorage 에 둔다 */
const CLOSED_OPEN_KEY = 'looknmedam.closedOpen'
let closedOpen = true
try {
  closedOpen = localStorage.getItem(CLOSED_OPEN_KEY) !== '0'
} catch {}
/** 지금 다시 여는 세션, 열지 못한 세션들 */
let reopening: string | null = null
const reopenFailed = new Set<string>()
let rev = -1
let filter: Category = 'all'
try {
  const saved = localStorage.getItem(FILTER_KEY)
  if (saved && (CATEGORIES as string[]).includes(saved)) filter = saved as Category
} catch {}

document.head.insertAdjacentHTML('beforeend', `<style>${STYLE}</style>`)
document.head.append(viewStyle) // 본 스타일 뒤 (같은 우선순위면 뒤가 이긴다)
document.body.innerHTML = shellHtml(lang)
const $ = (id: string) => document.getElementById(id) as HTMLElement
// 내용이 그대로면 DOM(Document Object Model)을 다시 만들지 않는다. 다시 만들면 그림·애니메이션이 깜빡인다
const drawn = new WeakMap<Element, string>()
function setHtml(el: Element, html: string): boolean {
  if (drawn.get(el) === html) return false
  el.innerHTML = html
  drawn.set(el, html)
  return true
}

/** HTML 한 덩어리를 요소 하나로 */
function fromHtml(html: string): Element {
  const tpl = document.createElement('template')
  tpl.innerHTML = html
  return tpl.content.firstElementChild as Element
}

/** 묶음 머리 줄은 내용이 바뀌어도 새로 만들지 않고 고쳐 쓴다: 버튼과 폴더 틀은 그대로 두고, 속성(접힘·보고 있는 곳)과 바뀐 조각(폴더 속 그림, 이름·알약)만 바꾼다.
 *  같은 버튼이 남아야 접고 펼 때 폴더가 움직이고(CSS transition), 키보드 포커스가 그 자리에 남고, 움직이는 그림이 처음부터 다시 돌지 않는다.
 *  머리 줄이 아니거나 모양이 다르면 false (그때는 새로 만든다) */
function patchHead(el: Element, html: string): boolean {
  if (!el.classList.contains('gh')) return false
  const next = fromHtml(html)
  const parts = (root: Element | null) => [root?.querySelector('.fo > .fa'), root?.querySelector('.gx')]
  const [was, now] = [parts(el), parts(next)]
  if (!next?.classList.contains('gh') || [...was, ...now].some((part) => !part)) return false
  for (const a of [...el.attributes]) if (!next.hasAttribute(a.name)) el.removeAttribute(a.name)
  for (const a of [...next.attributes]) if (el.getAttribute(a.name) !== a.value) el.setAttribute(a.name, a.value)
  was.forEach((part, i) => {
    const fresh = now[i] as Element
    if (part && part.outerHTML !== fresh.outerHTML) part.replaceWith(fresh)
  })
  return true
}

/** 지난번에 그린 목록 줄 */
let listShown: Drawn<Element> = new Map()
/** 지난번에 그린 세션들 (× 로 막 빠진 칩이 어느 묶음에 있었는지 찾는 데 쓴다) */
let rowsShown: Row[] = []
/** 목록은 바뀐 줄만 갈아 끼운다 (patchList). 보고 있는 곳이 바뀌거나 묶음을 접을 때마다 모든 칩을 다시 만들면 승인 칩 깜빡임이 처음부터 다시 돌고,
 *  내 그림이 번쩍이고, 누른 칩의 눌림 표시(.opening)가 바로 사라진다 */
function setList(items: readonly Entry[]): void {
  const list = $('list')
  // 누르는 중인 칩은 다시 그린 뒤에도 눌림 표시를 잇는다 (누르면 그 워크스페이스로 가면서 보고 있는 곳 표시가 붙거나 자리가 바뀐다)
  const opening = list.querySelector<HTMLElement>('.opening')?.dataset.open
  listShown = patchList<Element>(listShown, items, {
    make: fromHtml,
    children: () => [...list.children],
    remove: (el) => el.remove(),
    insertBefore: (el, at) => void list.insertBefore(el, at),
    patch: patchHead
  })
  if (opening !== undefined) list.querySelector(`[data-open="${CSS.escape(opening)}"]`)?.classList.add('opening')
}

/** 묶음 머리 줄의 상태 개수를 폴더 이름이 다 보이는 가장 넉넉한 모양으로 맞춘다
 *  (fitCounts: 글자 알약 → 색 점과 숫자 → 이름 줄바꿈).
 *  늘 알약부터 다시 재므로 몇 번 불러도 같은 결과이고, 그리는 작업 안에서 재어 깜빡이지 않는다 */
function fitHeads(): void {
  if (setOpen) return // 설정 화면에서는 목록이 숨어 있어 너비가 0 으로 재진다 (닫으면 다시 그리며 잰다)
  const text = document.createRange()
  fitCounts(
    [...$('list').querySelectorAll<HTMLElement>('.gh')],
    (head, shape) => {
      for (const name of ['dots', 'wrap'] as const) head.classList.toggle(name, SHAPE_CLASSES[shape].includes(name))
    },
    (head) => {
      const name = head.querySelector('.gw')
      const row = head.querySelector('.gn')
      if (!name || !row) return true
      text.selectNodeContents(name)
      // 글자(glyphs)가 이름 칸(box) 안에 다 있고, 이름 줄(line) 밖으로 밀려나 알약과 겹치지도 않는가
      const [glyphs, box, line] = [text.getBoundingClientRect(), name.getBoundingClientRect(), row.getBoundingClientRect()]
      return nameFits(glyphs.width, box.width, glyphs.right, line.right)
    }
  )
  fitTitles()
}
/** 제목 줄이 한 줄에 들어가게 '완료 모두 확인'의 글자를 고른다: 긴 글자 → 짧은 글자 → 그림만 */
function fitTitles(): void {
  for (const row of $('list').querySelectorAll<HTMLElement>('.sec:has(#dismissAll)')) {
    const last = row.lastElementChild as HTMLElement
    const room = row.clientWidth - parseFloat(getComputedStyle(row).paddingRight)
    for (const level of ['full', 'short', 'icon']) {
      for (const name of ['short', 'icon']) row.classList.toggle(name, name === level)
      if (last.offsetLeft + last.offsetWidth <= room + 1) break // 정수로 반올림된 값이라 1px 까지는 같은 것으로 본다
    }
  }
}
/** '완료 모두 확인'의 설명이 떠 있으면 보이는 영역에서 잘리지 않는 쪽에 둔다 (tipAbove). 자리가 있으면 늘 아래쪽이다 */
function placeTip(): void {
  const b = document.getElementById('dismissAll')
  if (!b?.matches(':hover, :focus-visible')) return
  const row = (b.parentElement as HTMLElement).getBoundingClientRect()
  b.classList.toggle('up', tipAbove(row.top, row.bottom, parseFloat(getComputedStyle(b, '::after').height), document.documentElement.clientHeight))
}
for (const type of ['mouseover', 'focusin', 'scroll', 'resize']) window.addEventListener(type, placeTip, { capture: true, passive: true })
// 패널 너비가 바뀌면 다시 잰다 (높이만 바뀐 것은 목록을 그릴 때 이미 쟀다). 탭 줄처럼 관찰 알림 밖(다음 프레임)에서 클래스를 바꾼다
let listWidth = -1
new ResizeObserver(([entry]) => {
  if (entry.contentRect.width === listWidth) return
  listWidth = entry.contentRect.width
  requestAnimationFrame(fitHeads)
}).observe($('list'))

/** 탭 여백 단계: 넉넉함 → 좁힘 → 좁히고 색 점 숨김 */
const TAB_LEVELS = [[], ['tight'], ['tight', 'nodot']] as const
/** 탭이 한 줄에 들어가는 가장 넉넉한 단계를 고른다 (첫 탭과 끝 탭의 높이가 같으면 한 줄). 늘 처음부터 재므로 몇 번 불러도 같은 결과 */
function fitTabs(): void {
  const bar = $('tabs')
  const first = bar.firstElementChild as HTMLElement | null
  const last = bar.lastElementChild as HTMLElement | null
  if (!first || !last) return
  const use = (level: readonly string[]) => {
    bar.classList.toggle('tight', level.includes('tight'))
    bar.classList.toggle('nodot', level.includes('nodot'))
  }
  use(firstFit<readonly string[]>(TAB_LEVELS, (level) => {
    use(level)
    return first.offsetTop === last.offsetTop
  }))
}
// 패널 너비·글꼴이 바뀌면 다시 잰다. 클래스는 관찰 알림 밖(다음 프레임)에서 바꾼다 (안에서 바꾸면 "ResizeObserver loop" 오류)
new ResizeObserver(() => requestAnimationFrame(fitTabs)).observe($('tabs'))

/** 초점이 있던 버튼이 사라질 때 초점을 옮겨 둘 곳: 켜진 분류 탭, 없으면 첫 탭 */
const focusTab = (): void => ($('tabs').querySelector<HTMLElement>('[data-filter].on') ?? $('tabs').querySelector<HTMLElement>('[data-filter]'))?.focus()

function render(): void {
  // 다시 그려도 키보드로 고른 칩·탭에 포커스가 남게
  const active = document.activeElement as HTMLElement | null
  // 닫혀 있던 책갈피의 줄에 초점이 있는데 그 세션이 다시 나타났으면 그 세션의 줄이나 칩으로
  const again = active?.dataset.again === undefined ? undefined : rows.find((r) => r.sessionId === active.dataset.again)
  const chipFocus = active && focusTargets(again ? { open: again.key } : active.dataset, [...rows, ...rowsShown], [...listShown.keys()].filter((k) => k.startsWith('head:')).map((k) => k.slice(5)), filter)
  const focusSel = chipFocus
    ? null
    : active?.dataset.filter !== undefined
      ? `[data-filter="${CSS.escape(active.dataset.filter)}"]`
      : active?.dataset.pick !== undefined
        ? `[data-pick="${CSS.escape(active.dataset.pick)}"]`
        : active?.dataset.up !== undefined
          ? `[data-up="${CSS.escape(active.dataset.up)}"]`
          : active?.dataset.down !== undefined
            ? `[data-down="${CSS.escape(active.dataset.down)}"]`
            : active?.dataset.size !== undefined
              ? `[data-size="${CSS.escape(active.dataset.size)}"]`
              : active?.dataset.fold !== undefined
              ? `[data-fold="${CSS.escape(active.dataset.fold)}"]`
              : active?.dataset.layout !== undefined
              ? `[data-layout="${CSS.escape(active.dataset.layout)}"]`
              : active?.dataset.viewColor !== undefined
              ? `[data-view-color="${CSS.escape(active.dataset.viewColor)}"]`
              : active?.dataset.viewStrength !== undefined
              ? `[data-view-strength="${CSS.escape(active.dataset.viewStrength)}"]`
              : active?.dataset.keep !== undefined
                ? `[data-keep="${CSS.escape(active.dataset.keep)}"]`
                : active?.dataset.toggle !== undefined
                  ? `[data-toggle="${CSS.escape(active.dataset.toggle)}"]`
                  : active?.dataset.reopen !== undefined
                    ? `[data-reopen="${CSS.escape(active.dataset.reopen)}"]`
                    : active?.dataset.again !== undefined
                    ? `[data-again="${CSS.escape(active.dataset.again)}"]`
                    : active?.id ? `#${CSS.escape(active.id)}` : null
  const headFocus = active?.dataset.fold
  const [was, has] = [rowsShown, (name: string, value: string) => document.querySelector<HTMLElement>(`[data-${name}="${CSS.escape(value)}"]`)]
  renderChar()
  if (setHtml($('tabs'), tabsHtml(counts, filter, lang, order))) fitTabs() // 같은 작업 안에서 재어 깜빡이지 않는다
  if (loaded && layoutReady) {
    setList(listEntries(sortRows(rows, order), counts, filter, Date.now(), art, lang, layout, folds, order, folder, pins, openingPin))
    fitHeads()
  }
  if (loaded) setHtml($('upd'), update ? updateHtml(update, lang) : '')
  if (loaded) setHtml($('closed'), closedHtml(closed, closedOpen, Date.now(), lang, { opening: reopening, failed: reopenFailed }))
  rowsShown = rows
  if (focusSel) document.querySelector<HTMLElement>(focusSel)?.focus()
  // ✓✓ 완료 모두 확인에 초점이 있는 채로 버튼이 사라지면 (Enter 로 완료를 모두 옮겼을 때) 초점이 BODY 로 빠진다 → 탭 줄로
  if (active?.id === 'dismissAll' && !document.getElementById('dismissAll')) focusTab()
  placeTip() // 위의 줄이 늘거나 줄어 제목 줄이 옮겨졌을 수 있다
  // 초점이 있던 머리 줄이 다른 폴더로 합쳐졌으면 그 세션이 들어간 새 머리 줄로
  if (headFocus !== undefined && !has('fold', headFocus)) movedHeads(headFocus, was, rows).map((k) => has('fold', k)).find(Boolean)?.focus()
  // 칩·✓·× 는 사라졌을 수 있다 (묶음이 접혔거나 확인함으로 감) → 그다음 가까운 곳 (키보드 자리를 잃지 않게)
  for (const [i, [name, value]] of (chipFocus || []).entries()) {
    const el = has(name, value)
    if (el) return el.focus({ preventScroll: i > 0 }) // 대신 고른 곳이 멀어도 보던 자리에서 화면이 튀지 않게
  }
}

/** 받아 둔 목록을 화면에 그린다. 목록을 실제로 그렸으면 true.
 *  목록 모양을 아직 못 읽었으면 목록은 그리지 못하고 false 다 (읽히면 그때 그린다: 맨 아래 layoutReads 를 기다리는 곳).
 *  sessionReads 는 true 인 때에만 제대로 온 것으로 친다 (기다리던 다시 읽기를 버리고, 그 전에 시작한 읽기의 실패를 알리지 않는다).
 *  그리다 예외가 나면 여기서 끝나지 않아, 그 목록은 실패로 남는다 (오류 글씨, 다시 읽기) */
function paint(): boolean {
  $('err').style.display = 'none'
  render()
  return layoutReady
}

/** 받은 목록을 넣고 그린다. 목록을 실제로 그렸는지를 돌려준다 (늦게 도착한 옛 목록은 그리지 않는다 → false) */
function apply(snap: Snapshot): boolean {
  if (snap.rev < rev) return false // 늦게 도착한 옛 목록: 건너뛴다 (제대로 온 것으로 치지 않는다. 맞춰 둔 다시 읽기가 남는다)
  rev = snap.rev
  rows = snap.rows
  counts = snap.counts
  closed = snap.closed
  serverPins = snap.pins
  usePins()
  update = snap.update && snap.update !== dismissedUpdate ? snap.update : undefined
  // 칸에서 빠진 세션의 '열지 못함' 표시는 버린다
  for (const id of [...reopenFailed]) if (!closed?.some((c) => c.sessionId === id)) reopenFailed.delete(id)
  loaded = true
  return paint()
}

/** 업데이트 소식 줄을 닫는다 (새로워진 점이면 그 버전의 릴리스 노트를 먼저 연다). 화면에서 먼저 빼고 워커에 알린다.
 *  줄 안에 키보드 초점이 있었으면 탭 줄로 옮긴다 (버튼이 사라져 초점을 잃지 않게) */
function dismissUpdate(openNotes: boolean): void {
  const version = update
  if (!version) return
  const hadFocus = $('upd').contains(document.activeElement)
  if (openNotes) void orca.shell?.openExternal(releaseUrl(version)).catch(() => {})
  dismissedUpdate = version
  update = undefined
  render()
  if (hadFocus) focusTab()
  void orca.plugin.request('update.dismiss').catch(() => {
    dismissedUpdate = undefined // 닫지 못했다 → 워커가 아는 대로 다시 그린다
    void load()
  })
}

/** 의견·문제 보내기: 진단 정보(개수·버전)를 붙인 GitHub 새 이슈 화면을 기본 브라우저로 연다 */
async function report(): Promise<void> {
  try {
    const diag = await orca.plugin.request('report.diagnostics')
    await orca.shell?.openExternal(issueUrl(diag, { os: osOf(navigator.userAgent), lang }))
  } catch {
    // 진단 정보를 못 받아도 빈 양식이라도 연다
    await orca.shell?.openExternal(ISSUE_NEW_URL).catch(() => {})
  }
}

/** 목록을 읽는다. 못 읽으면 알리고 잠시 뒤 저절로 다시 읽는다 (새로 고침 버튼이 없다). 읽히면 apply 가 알림을 지운다.
 *  워커의 알림(sessions.changed)으로 온 목록도 같은 길(sessionReads.draw → apply)로 그리며, 목록을 실제로 그린 때에 기다리던 다시 읽기를 버린다.
 *  어느 길로 온 목록이든 그리다가 예외가 나면 알리고 다시 읽는다 (화면이 옛 목록에 조용히 멈추지 않게).
 *  목록 모양을 기다리다 나중에 그리는 첫 화면도 같은 길(sessionReads.guard)로 감싼다 */
const sessionReads = retryRead(() => orca.plugin.request('sessions.get'), apply, (e) => {
  $('err').textContent = m.loadError((e as Error).message)
  $('err').style.display = 'block'
}, RETRY_MS)
const load = sessionReads.read

/** 워커 응답을 기다리지 않고 화면부터 바꾼다 (워커가 보내는 다음 목록이 최종 상태) */
function optimistic(key: string, change: 'seen' | 'hide'): void {
  const row = rows.find((r) => r.key === key)
  if (!row || row.state !== 'done') return
  if (change === 'hide') rows = rows.filter((r) => r.key !== key)
  else if (!row.dismissed) rows = rows.map((r) => (r.key === key ? { ...r, dismissed: true } : r))
  else return
  counts = countByCategory(rows)
  render()
}

/** 칩을 누르면 바로 눌림 표시 → 이동. 이동이 안 되면 목록을 다시 받아 원래대로 */
async function openSession(key: string): Promise<void> {
  optimistic(key, 'seen')
  const chip = () => document.querySelector<HTMLElement>(`[data-open="${CSS.escape(key)}"]`)
  chip()?.classList.add('opening')
  try {
    const { opened } = await orca.plugin.request('session.open', { key })
    if (!opened) void load()
  } catch {
    void load()
  } finally {
    chip()?.classList.remove('opening')
  }
}

// ── 책갈피 (src/pins.ts) ──────────────────────────────────────────────
let sayTimer: ReturnType<typeof setTimeout> | undefined
/** 패널 아래쪽의 짧은 안내. undo 가 있으면 되돌리기 버튼을 달고 조금 더 오래 둔다. 커서나 초점이 안내 위에 있는 동안은 지우지 않는다 */
function say(message: string, undo?: () => void): void {
  const box = $('say')
  const line = document.createElement('span')
  line.textContent = message
  box.replaceChildren(line)
  if (undo) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = m.undo
    button.addEventListener('click', () => {
      box.replaceChildren()
      undo()
    })
    box.append(button)
  }
  clearTimeout(sayTimer)
  const ms = undo ? 6_000 : 4_000
  const hide = () => {
    if (box.matches(':hover, :focus-within')) sayTimer = setTimeout(hide, 1_000)
    else box.replaceChildren()
  }
  sayTimer = setTimeout(hide, ms)
}

const stillMotion = matchMedia('(prefers-reduced-motion: reduce)')
/** 목록의 줄마다 지금 높이. 같은 세션은 칩이든 책갈피 줄이든 같은 이름으로 적는다 */
const spots = (): Map<string, { el: Element; top: number }> =>
  new Map([...listShown].map(([key, { el }]) => {
    const open = (el as HTMLElement).dataset.open ?? el.querySelector<HTMLElement>('[data-open]')?.dataset.open
    return [open === undefined ? key : `row:${open}`, { el, top: el.getBoundingClientRect().top }]
  }))
/** 다시 그리면서 자리가 바뀐 줄은 있던 곳에서 새 자리로 미끄러지고, 막 꽂은 리본은 살짝 튕긴다. '동작 줄이기'면 그리기만 한다 */
function renderMoving(popped: string | null): void {
  if (stillMotion.matches) return render()
  const was = spots()
  render()
  for (const [name, { el, top }] of spots()) {
    const from = was.get(name)
    if (from && Math.abs(from.top - top) > 1) el.animate([{ transform: `translateY(${from.top - top}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.9,.25,1)' })
  }
  if (popped === null) return
  for (const bow of document.querySelectorAll(`[data-pin="${CSS.escape(popped)}"] i`)) {
    bow.animate([{ transform: 'scale(.3) rotate(-14deg)' }, { transform: 'scale(1.3) rotate(5deg)' }, { transform: 'none' }], { duration: 420, easing: 'ease-out' })
  }
}

/** 책갈피를 꽂거나(pin) 뺀다(null). 화면은 먼저 바꾸고, 저장하지 못하면 되돌리고 알린다 */
async function changePin(sessionId: string, change: PinChange): Promise<void> {
  pinChanges.set(sessionId, change)
  usePins()
  renderMoving(change.pin ? sessionId : null)
  const on = !!change.pin
  const res = await orca.plugin
    .request('pins.set', { sessionId, on, ...(change.at === undefined ? {} : { at: change.at }), ...(change.pin?.key === undefined ? {} : { key: change.pin.key }) })
    .catch(() => ({ ok: false as const, reason: 'storage' as const }))
  // 됐으면 워커가 곧 새 목록을 보낸다. 그 전에 다시 그려도 그대로이게 여기서도 바뀐 것으로 친다
  if (res.ok && serverPins) serverPins = withChanges(serverPins, new Map([[sessionId, change]]))
  if (pinChanges.get(sessionId) !== change) return // 그 사이 또 눌렀다: 나중 것의 답을 기다린다
  pinChanges.delete(sessionId)
  usePins()
  if (res.ok) return render()
  renderMoving(null)
  say(res.reason === 'full' ? m.markFull(MAX_PINS) : on ? m.markFailed : m.unmarkFailed)
}

/** 리본을 눌렀거나 B 키를 눌렀다. from: 누른 칩이나 줄 (같은 세션이 두 탭에 있으면 누른 쪽을 꽂는다) */
function togglePin(sessionId: string, from?: HTMLElement | null): void {
  if (!pins) return say(m.marksUnread)
  const at = pins.findIndex((p) => p.sessionId === sessionId)
  const refocus = () => document.querySelector<HTMLElement>(`[data-pin="${CSS.escape(sessionId)}"]`)?.focus({ preventScroll: true })
  if (at >= 0) {
    const pin = pins[at]
    const line = document.activeElement?.closest<HTMLElement>('.mk')
    const place = line ? [...document.querySelectorAll('.mk')].indexOf(line) : -1 // 내 차례에 있는 것은 줄이 없어 at 과 다를 수 있다
    void changePin(sessionId, { pin: null })
    // 탭이 닫힌 줄은 빼면 갈 곳이 없다 → 초점을 그 자리에 온 줄(없으면 앞줄), 하나도 없으면 켜진 탭에 둔다
    if (line?.classList.contains('shut')) {
      const left = document.querySelectorAll<HTMLElement>('.mk .mkb')
      ;(left[Math.min(place, left.length - 1)] ?? document.querySelector<HTMLElement>(`#tabs [data-filter="${filter}"]`))?.focus({ preventScroll: true })
    }
    return say(m.unmarked, () => {
      void changePin(sessionId, { pin, at })
      refocus()
    })
  }
  const same = rows.filter((r) => r.sessionId === sessionId)
  const row = same.find((r) => r.key === from?.dataset.open) ?? same[0]
  if (!row) return
  if (pins.length >= MAX_PINS) return say(m.markFull(MAX_PINS))
  void changePin(sessionId, { pin: { ...pinOf(row, sessionId), key: row.key } })
  say(m.marked, () => {
    void changePin(sessionId, { pin: null })
    refocus()
  })
}

/** 줄이 없는 책갈피를 연다 (대화를 이어 열거나 워크스페이스를 연다). 못 열면 알리고 줄은 그대로 둔다 */
async function openPin(sessionId: string): Promise<void> {
  if (openingPin) return // 한 번에 하나만
  openingPin = sessionId
  render()
  const { ok } = await orca.plugin.request('pins.open', { sessionId }).catch(() => ({ ok: false }))
  openingPin = null
  render()
  if (ok) return
  say(m.markOpenFailed)
  // 여는 동안 버튼이 막혀 키보드 포커스가 빠졌으면 그 줄로 돌려놓는다
  if (!document.activeElement || document.activeElement === document.body) {
    document.querySelector<HTMLElement>(`[data-again="${CSS.escape(sessionId)}"]`)?.focus({ preventScroll: true })
  }
}

/** 최근에 닫은 세션을 새 탭에서 이어 연다. 여는 동안 그 줄을 흐리게, 못 열면 그 줄에 안내를 남긴다 */
async function reopen(sessionId: string): Promise<void> {
  if (reopening) return // 한 번에 하나만
  reopening = sessionId
  reopenFailed.delete(sessionId)
  render()
  let ok = false
  try {
    ok = (await orca.plugin.request('closed.reopen', { sessionId })).ok
  } catch {}
  reopening = null
  if (ok) {
    closed = closed?.filter((c) => c.sessionId !== sessionId) // 워커가 보내는 다음 목록에서도 빠져 있다
    render() // 포커스는 옮기지 않는다: Orca 가 새 탭으로 옮겨 둔 키보드 포커스를 패널로 빼앗지 않게
    return
  }
  reopenFailed.add(sessionId)
  render()
  // 여는 동안 버튼이 막혀 키보드 포커스가 빠졌으면 그 줄의 버튼으로 돌려놓는다
  if (!document.activeElement || document.activeElement === document.body) {
    document.querySelector<HTMLElement>(`[data-reopen="${CSS.escape(sessionId)}"]`)?.focus({ preventScroll: true })
  }
}

// ── 내 캐릭터 ──────────────────────────────────────────────
let charShown = ''
function renderChar(): void {
  const box = $('set')
  box.classList.toggle('open', setOpen)
  document.body.classList.toggle('set-open', setOpen) // 패널 전체가 설정 화면 (맨 위 바·탭·목록은 숨김)
  $('setBtn').setAttribute('aria-expanded', String(setOpen))
  if (!setOpen) return
  const html = settingsHtml(custom, order, size, view, prefs, lang, layout)
  if (html === charShown) return // 같은 내용이면 다시 그리지 않는다 (30초 새로 그림·끌어 놓기 표시 유지)
  box.innerHTML = html
  charShown = html
  showNotes()
}

function openChar(): void {
  setScroll = window.scrollY
  setOpen = true
  if (!prefs) void loadPrefs() // 보관·알림을 아직 못 받았다 (워커가 저장해 둔 설정을 못 읽는 동안에는 답하지 않는다) → 열 때마다 다시 읽어 본다
  render()
  window.scrollTo(0, 0)
  document.querySelector<HTMLElement>('#setClose')?.focus()
}

/** 설정 화면의 ← 는 ⚙ 와 같은 자리에 있다. 마우스로 ← 를 눌러 돌아오면 커서가 ⚙ 위에 놓여, 가만히 있어도 ⚙ 설명이 곧바로 업데이트 소식과 탭을 덮는다.
 *  그래서 커서가 ⚙ 밖에서 움직일 때까지 ⚙ 의 커서 설명을 쉰다 (그다음에 다시 대면 뜬다) */
function restGearTip(): void {
  const gear = $('setBtn')
  if (gear.classList.contains('rest')) return
  gear.classList.add('rest')
  const wake = (ev: Event) => {
    if (gear.contains(ev.target as Node)) return
    gear.classList.remove('rest')
    document.removeEventListener('pointermove', wake)
  }
  document.addEventListener('pointermove', wake)
}

function closeChar(focusButton: boolean): void {
  setOpen = false
  for (const [s, n] of slotNotes) if (!n.busy) slotNotes.delete(s)
  showNotes()
  render()
  // 숨어 있는 동안 fitTabs 는 높이 0 으로 재므로, 탭이 다시 보이는 이 작업 안에서 다시 잰다 (깜빡이지 않게)
  fitTabs()
  window.scrollTo(0, setScroll)
  if (focusButton) $('setBtn').focus({ preventScroll: true })
  restGearTip()
}

// ── 보관·알림 (워커가 플러그인 저장소에 갖는다: prefs.get·prefs.set) ──────────────────
/** 저장 중인 값 수. 그 사이 읽은 값은 옛 값일 수 있어 버리고, 마지막 저장이 끝나면 다시 읽는다 */
let prefSaving = 0
/** 읽기·저장을 시작할 때마다 오른다. 읽기가 끝났을 때 번호가 달라져 있으면 그 사이 더 새로운 읽기·저장이 시작된 것이라 버린다
 *  (늦게 도착한 옛 값이 화면을 덮지 않게) */
let prefGen = 0
/** 마지막으로 읽어 온 값. 그 뒤의 읽기가 한 번 실패해도 이 값으로 그린다 (처음부터 못 읽으면 null) */
let prefsRead: Prefs | null = null
async function loadPrefs(): Promise<void> {
  const gen = ++prefGen
  let got: unknown
  let ok = true
  try {
    got = await orca.plugin.request('prefs.get')
  } catch {
    ok = false
  }
  if (gen !== prefGen || prefSaving) return
  // 못 읽으면 마지막으로 읽은 값으로 (바꾼 척한 값을 남기지 않는다). 한 번도 못 읽었으면 null 이라 보관·알림만 빠진다
  if (ok) prefsRead = parsePrefs(got)
  prefs = prefsRead
  render()
}

/** 값 하나를 바꾸고 저장한다. 화면은 먼저 바꾸고, 저장이 안 되면 저장된 값으로 되돌린다 */
async function savePref(key: (typeof PREF_KEYS)[number], value: number | boolean): Promise<void> {
  if (!prefs) return
  prefs = { ...prefs, [key]: value }
  render()
  prefGen++ // 지금 읽는 중인 값은 이 저장보다 옛 값이다
  prefSaving++
  try {
    // 워커가 저장한 전체 값을 돌려준다. 뒤이은 읽기가 실패해도 화면이 저장 전 값으로 돌아가지 않게 이것을 저장된 값으로 둔다
    prefsRead = parsePrefs(await orca.plugin.request('prefs.set', { key, value }))
  } catch (e) {
    console.warn('looknmedam: could not save setting', key, e)
  } finally {
    prefSaving--
  }
  if (!prefSaving) await loadPrefs()
}

// ── 순서 ──────────────────────────────────────────────
async function loadOrder(): Promise<void> {
  order = parseOrder(await orca.storage.get(ORDER_KEY).catch(() => null))
  render()
}

/** 순서를 바꾸고 저장한다. 화면은 먼저 바꾼다 */
async function saveOrder(next: Kind[]): Promise<void> {
  order = next
  render()
  await orca.storage.set(ORDER_KEY, next).catch(() => {})
}

// ── 캐릭터 크기 ──────────────────────────────────────────────
function useSize(v: unknown): void {
  size = parseSize(v)
  applySize()
  try {
    localStorage.setItem(SIZE_LOCAL_KEY, size)
  } catch {}
  render()
}

async function loadSize(): Promise<void> {
  let saved: unknown
  try {
    saved = await orca.storage.get(SIZE_KEY)
  } catch {
    return // 저장소를 못 읽으면 지금 크기를 그대로 둔다 (보통으로 되돌리지 않는다)
  }
  useSize(saved)
}

/** 크기를 바꾸고 저장한다. 화면은 먼저 바꾼다 */
async function saveSize(next: Size): Promise<void> {
  useSize(next)
  await orca.storage.set(SIZE_KEY, next).catch(() => {})
}

// ── 목록 모양·접힌 묶음 ──────────────────────────────────────────────
function useLayout(v: unknown): void {
  layout = parseLayout(v)
  try {
    localStorage.setItem(LAYOUT_LOCAL_KEY, layout)
  } catch {}
  render()
}

const layoutReads = latestRead(() => orca.storage.get(LAYOUT_KEY), useLayout)

/** 목록 모양을 바꾸고 저장한다. 화면은 먼저 바꾼다 */
async function saveLayout(next: ListLayout): Promise<void> {
  layoutReads.drop()
  useLayout(next)
  await orca.storage.set(LAYOUT_KEY, next).catch(() => {})
}

function useFolds(next: Folds): void {
  folds = next
  try {
    localStorage.setItem(FOLDS_LOCAL_KEY, JSON.stringify(parseFolds(folds)))
  } catch {}
  render()
}

/** 저장은 워커에 맡긴다 (지운 워크스페이스 정리와 겹쳐도 서로 덮지 않게) */
const foldMem = foldMemory({
  read: () => orca.storage.get(FOLDS_KEY),
  save: (changes) => orca.plugin.request('groups.fold', { folds: changes }),
  use: useFolds
})

/** 묶음 머리 줄과 모두 접기·펼치기의 누름. 처리했으면 true */
function foldClick(t: HTMLElement): boolean {
  const head = t.closest<HTMLElement>('[data-fold]')
  if (head) {
    void foldMem.fold(folds, [head.dataset.fold as string], head.getAttribute('aria-expanded') !== 'true')
    return true
  }
  if (t.id !== 'foldAll') return false
  const { groups } = groupRows(sortRows(rows, order), folds, pinnedKeys(pins))
  void foldMem.fold(folds, groups.map((g) => g.key), !anyOpen(groups))
  return true
}

/** 색을 화면에 적용한다. 설정 화면은 다시 그리지 않고 눌림 표시만 바꾼다:
 *  다시 그리면 색 고르기 칸이 새로 만들어져, 열려 있던 고르기 창(macOS 는 떠 있는 창)이 닫히고 고르던 색을 잃는다 */
function useView(v: unknown): void {
  view = parseView(v)
  applyView()
  try {
    localStorage.setItem(VIEW_LOCAL_KEY, JSON.stringify(view))
  } catch {}
  markView()
}

/** 설정 화면의 색·진하기 눌림, 직접 고르기 표시와 값을 지금 색에 맞춘다 (설정 화면이 닫혀 있으면 할 일 없음) */
function markView(): void {
  for (const b of document.querySelectorAll<HTMLElement>('[data-view-color]')) b.setAttribute('aria-pressed', String(b.dataset.viewColor === view.color))
  for (const b of document.querySelectorAll<HTMLElement>('[data-view-strength]')) b.setAttribute('aria-pressed', String(b.dataset.viewStrength === view.strength))
  document.querySelector('.vsw-own')?.classList.toggle('on', !(VIEW_COLORS as readonly string[]).includes(view.color))
  const pick = document.getElementById('viewPick') as HTMLInputElement | null
  const want = pickValue(view)
  if (pick && pick.value !== want && document.activeElement !== pick) pick.value = want
}

async function loadView(): Promise<void> {
  const gen = viewGen
  let saved: unknown
  try {
    saved = await orca.storage.get(VIEW_KEY)
  } catch {
    return // 저장소를 못 읽으면 지금 색을 그대로 둔다
  }
  if (gen !== viewGen) return // 읽는 사이에 이 패널이 색을 바꿨다 (그 저장이 다시 알려 온다)
  useView(saved)
}

/** 색을 바꾸고 저장한다. 화면은 먼저 바꾼다 */
async function saveView(next: View): Promise<void> {
  clearTimeout(viewSaveTimer)
  viewGen++
  useView(next)
  await orca.storage.set(VIEW_KEY, view).catch(() => {})
}

function useCustom(v: unknown): void {
  custom = parseCustom(v)
  art = artOf(custom)
  folder = folderArtOf(custom)
  render()
}

/** 일곱 칸을 다시 읽는다. 읽기가 겹치면 마지막에 시작한 것만 쓴다: 늦게 온 옛 응답이 방금 뺀 그림을 되살리지 않게.
 *  약속은 유효한(마지막) 읽기가 끝날 때 끝난다 (저장·빼기 뒤에 기다리는 쪽은 화면이 새 값으로 바뀐 뒤에 이어 간다) */
const customReads = latestRead(() => readSlots((key) => orca.storage.get(key)), useCustom)
const loadCustom = (): Promise<void> => customReads.run()

/** 칸마다 지금 알릴 말. busy 는 진행 중이라는 안내, 아니면 오류. 한 칸의 일이 다른 칸의 말을 지우지 않는다 */
const slotNotes = new Map<PictureSlot, { text: string; busy: boolean }>()
function showNotes(): void {
  for (const [id, busy] of [['charBusy', true], ['charErr', false]] as const) {
    const el = document.getElementById(id)
    const text = [...new Set([...slotNotes.values()].filter((n) => n.busy === busy).map((n) => n.text))].join('\n')
    if (el && el.textContent !== text) el.textContent = text
  }
}
function note(slot: PictureSlot, text: string | null, busy = false): void {
  if (text) slotNotes.set(slot, { text, busy })
  else slotNotes.delete(slot)
  showNotes()
}

/** 칸 하나만 바꾼다 (url 이 null 이면 뺀다). 칸마다 키가 달라 연달아 바꿔도 서로 덮지 않는다.
 *  after 는 저장한 뒤 남길 말, failed 는 저장하지 못했을 때의 말 */
async function saveSlot(slot: PictureSlot, url: string | null, job: number, failed: string, after: string | null = null): Promise<void> {
  let text = after
  try {
    if (url) await orca.storage.set(keyOf(slot), url)
    else await orca.storage.delete(keyOf(slot))
  } catch (e) {
    console.warn('looknmedam: could not save picture', e)
    text = failed
  }
  // 알릴 말이 없으면 진행 안내만 지운다: 그 사이 거절된 다른 파일의 말은 남긴다
  if (jobs.isLast(slot, job) && (text || slotNotes.get(slot)?.busy)) note(slot, text)
  await loadCustom()
}

/** 담이로 되돌리기: 여섯 칸과 폴더 속 그림을 모두 지운다 */
async function resetDam(): Promise<void> {
  for (const s of PICTURE_SLOTS) {
    jobs.take(s, jobs.next())
    note(s, null)
  }
  await Promise.all(PICTURE_SLOTS.map((s) => orca.storage.delete(keyOf(s)).catch(() => {})))
  await loadCustom()
}

const SIZE = PICTURE_PX
/** 읽는 그림 파일의 크기 한도 */
const MAX_FILE_BYTES = 20 * 1024 * 1024

/** 그림을 가운데 정사각형으로 잘라 한 변 px 인 canvas 에 그린다 */
function squareCanvas(pic: CanvasImageSource, w: number, h: number, px: number): HTMLCanvasElement {
  const { sx, sy, size } = coverCrop(w, h)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(pic, sx, sy, size, size, 0, 0, px, px)
  return canvas
}

/** 그림을 자르지 않고 비율대로 줄여 긴 쪽이 px 인 canvas 에 그린다 (폴더 속 그림).
 *  square 면 한 변 px 인 정사각형의 가운데에 넣고 남는 곳은 투명하게 둔다 (움직이는 WebP 는 장면이 정사각형이어야 한다) */
function wholeCanvas(pic: CanvasImageSource, w: number, h: number, px: number, square = false): HTMLCanvasElement {
  const size = containSize(w, h, px)
  const canvas = document.createElement('canvas')
  canvas.width = square ? px : size.w
  canvas.height = square ? px : size.h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(pic, 0, 0, w, h, Math.round((canvas.width - size.w) / 2), Math.round((canvas.height - size.h) / 2), size.w, size.h)
  return canvas
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('read'))
    reader.onload = () => resolve(reader.result as string)
    reader.readAsDataURL(file)
  })
}

function openPicture(url: string): Promise<HTMLImageElement> {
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
async function shrink(file: File, whole: boolean, on: { opened: () => boolean; slow: () => void; stopped: () => boolean }): Promise<{ url: string; still: boolean } | null> {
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

/** GIF 를 줄이는 동안 같은 칸에 다른 그림을 고르거나 뺐으면 나중에 시킨 쪽만 남긴다 */
const jobs = slotJobs()

async function putPicture(slot: PictureSlot, file: File | undefined): Promise<void> {
  if (!file) return
  const job = jobs.next()
  const size = fileSizeText(file.size)
  if (file.size > MAX_FILE_BYTES) return note(slot, m.charTooBig(size, fileSizeText(MAX_FILE_BYTES)))
  let got: { url: string; still: boolean } | null
  try {
    got = await shrink(file, keepsWhole(slot), {
      opened: () => {
        if (!jobs.take(slot, job)) return false
        note(slot, null) // 앞서 남은 말
        return true
      },
      slow: () => note(slot, m.gifShrinking(size), true),
      stopped: () => !jobs.isLast(slot, job)
    })
  } catch {
    if (!jobs.isOlder(slot, job)) note(slot, m.charError)
    return
  }
  if (!got || !jobs.isLast(slot, job)) return
  // 저장은 됐지만 움직이지 않으면 그것을 알린다
  await saveSlot(slot, got.url, job, m.charSaveError(size), got.still ? m.gifStill(size) : null)
}

let pickSlot: PictureSlot = 'all'
const fileInput = $('file') as HTMLInputElement
fileInput.addEventListener('change', () => {
  const f = fileInput.files?.[0]
  fileInput.value = ''
  void putPicture(pickSlot, f)
})
const slotOf = (el: EventTarget | null) => (el as HTMLElement | null)?.closest?.<HTMLElement>('[data-slot]') ?? null
$('set').addEventListener('dragover', (ev) => {
  const s = slotOf(ev.target)
  if (!s) return
  ev.preventDefault()
  s.classList.add('drag')
})
$('set').addEventListener('dragleave', (ev) => {
  const s = slotOf(ev.target)
  if (s && !s.contains(ev.relatedTarget as Node | null)) s.classList.remove('drag')
})
// 칸 밖에 놓은 파일로 패널이 그 파일을 열어 버리지 않게
const isFileDrag = (ev: DragEvent) => !!ev.dataTransfer?.types?.includes('Files')
document.addEventListener('dragover', (ev) => { if (isFileDrag(ev)) ev.preventDefault() })
document.addEventListener('drop', (ev) => { if (isFileDrag(ev)) ev.preventDefault() })
$('set').addEventListener('drop', (ev) => {
  const s = slotOf(ev.target)
  if (!s) return
  ev.preventDefault()
  s.classList.remove('drag')
  void putPicture(s.dataset.slot as PictureSlot, ev.dataTransfer?.files?.[0])
})

/** ⚙ 와 설정 화면의 누름. 처리했으면 true */
function charClick(t: HTMLElement): boolean {
  if (t.closest('#setBtn')) {
    if (setOpen) closeChar(false)
    else openChar()
    return true
  }
  const keep = t.closest<HTMLElement>('[data-keep]')
  if (keep) {
    if (!prefs) return true
    const delta = keep.dataset.keep === '-1' ? -1 : 1
    void savePref('keepDays', stepKeep(prefs.keepDays, delta))
    // 다시 그린 뒤 누른 쪽 버튼에 포커스, 0 에 닿아 못 누르면 반대쪽 버튼
    const same = document.querySelector<HTMLButtonElement>(`[data-keep="${delta}"]`)
    const other = document.querySelector<HTMLButtonElement>(`[data-keep="${-delta}"]`)
    ;(same && !same.disabled ? same : other)?.focus()
    return true
  }
  const toggle = t.closest<HTMLElement>('[data-toggle]')
  if (toggle) {
    const key = TOGGLE_KEYS.find((k) => k === toggle.dataset.toggle)
    if (!prefs || !key) return true
    void savePref(key, !prefs[key])
    document.querySelector<HTMLElement>(`[data-toggle="${key}"]`)?.focus()
    return true
  }
  const up = t.closest<HTMLElement>('[data-up]')
  const down = t.closest<HTMLElement>('[data-down]')
  if (up || down) {
    const kind = (up ?? down)?.dataset[up ? 'up' : 'down'] as Kind
    void saveOrder(moveKind(order, kind, up ? -1 : 1))
    // 옮긴 줄의 같은 버튼에 포커스, 끝에 닿아 못 누르면 반대 버튼
    const same = document.querySelector<HTMLButtonElement>(`[data-${up ? 'up' : 'down'}="${kind}"]`)
    const other = document.querySelector<HTMLButtonElement>(`[data-${up ? 'down' : 'up'}="${kind}"]`)
    ;(same && !same.disabled ? same : other)?.focus()
    return true
  }
  if (t.id === 'resetOrder') {
    void saveOrder([...DEFAULT_ORDER])
    document.querySelector<HTMLElement>('#set [data-up]:not([disabled]), #set [data-down]')?.focus()
    return true
  }
  const sized = t.closest<HTMLElement>('[data-size]')
  if (sized) {
    void saveSize(parseSize(sized.dataset.size))
    return true
  }
  const shaped = t.closest<HTMLElement>('[data-layout]')
  if (shaped) {
    void saveLayout(parseLayout(shaped.dataset.layout))
    return true
  }
  const colored = t.closest<HTMLElement>('[data-view-color]')
  if (colored) {
    void saveView(parseView({ color: colored.dataset.viewColor, strength: view.strength }))
    return true
  }
  const strength = t.closest<HTMLElement>('[data-view-strength]')
  if (strength) {
    void saveView(parseView({ color: view.color, strength: strength.dataset.viewStrength }))
    return true
  }
  if (t.id === 'setClose') {
    closeChar(true)
    return true
  }
  if (t.id === 'resetDam') {
    void resetDam().then(() => document.querySelector<HTMLElement>('#set [data-pick]')?.focus())
    return true
  }
  const pick = t.closest<HTMLElement>('[data-pick]')
  if (pick) {
    pickSlot = pick.dataset.pick as PictureSlot
    fileInput.click()
    return true
  }
  const clear = t.closest<HTMLElement>('[data-clear]')
  if (clear) {
    const slot = clear.dataset.clear as PictureSlot
    const job = jobs.next()
    jobs.take(slot, job)
    note(slot, null)
    void saveSlot(slot, null, job, m.charClearError).then(() => document.querySelector<HTMLElement>(`[data-pick="${slot}"]`)?.focus())
    return true
  }
  return false
}
document.addEventListener('keydown', (ev) => {
  // 설정 화면이 열려 있으면 포커스가 어디 있든 Escape 로 닫는다
  if (ev.key === 'Escape' && setOpen) {
    ev.preventDefault()
    closeChar(true)
  }
})

document.addEventListener('click', (ev) => {
  const t = ev.target as HTMLElement
  if (charClick(t) || foldClick(t)) return
  const tab = t.closest<HTMLElement>('[data-filter]')
  if (tab) {
    const id = tab.dataset.filter as Category
    filter = filter === id && id !== 'all' ? 'all' : id
    try { localStorage.setItem(FILTER_KEY, filter) } catch {}
    render()
    return
  }
  if (t.closest('#updGo') || t.closest('#updX')) {
    dismissUpdate(!!t.closest('#updGo'))
    return
  }
  if (t.closest('#closedToggle')) {
    closedOpen = !closedOpen
    try { localStorage.setItem(CLOSED_OPEN_KEY, closedOpen ? '1' : '0') } catch {}
    render()
    return
  }
  const again = t.closest<HTMLElement>('[data-reopen]')
  if (again) {
    void reopen(again.dataset.reopen as string)
    return
  }
  const forget = t.closest<HTMLElement>('[data-forget]')
  if (forget) {
    const sessionId = forget.dataset.forget as string
    if (sessionId === reopening) return // 여는 중인 줄은 빼지 않는다
    closed = closed?.filter((c) => c.sessionId !== sessionId) // 화면부터 뺀다
    render()
    void orca.plugin.request('closed.remove', { sessionId }).catch(() => void load())
    return
  }
  const ribbon = t.closest<HTMLElement>('[data-pin]')
  if (ribbon) {
    togglePin(ribbon.dataset.pin as string, ribbon.closest<HTMLElement>('.chip'))
    return
  }
  const resumed = t.closest<HTMLElement>('[data-again]')
  if (resumed) {
    void openPin(resumed.dataset.again as string)
    return
  }
  const ok = t.closest<HTMLElement>('[data-dismiss]')
  if (ok) {
    ev.stopPropagation()
    const key = ok.dataset.dismiss as string
    optimistic(key, 'seen')
    void orca.plugin.request('session.dismiss', { key })
    return
  }
  const rm = t.closest<HTMLElement>('[data-hide]')
  if (rm) {
    ev.stopPropagation()
    const key = rm.dataset.hide as string
    optimistic(key, 'hide')
    void orca.plugin.request('session.hide', { key })
    return
  }
  const chip = t.closest<HTMLElement>('[data-open]')
  if (chip) void openSession(chip.dataset.open as string)
  if (t.closest('#reportBtn')) void report()
  // ☆ GitHub 에서 별 주기: 플러그인은 GitHub 로그인을 모르니 저장소 페이지만 연다 (★ Star 는 사용자가 거기서)
  if (t.closest('#starBtn')) void orca.shell?.openExternal(REPO_URL).catch(() => {})
  if (t.closest('#dismissAll')) void orca.plugin.request('sessions.dismissDone')
})
document.addEventListener('keydown', (ev) => {
  const t = ev.target as HTMLElement
  const session = t.closest?.<HTMLElement>('.chip[data-open], .mk')
  if (session && isPinKey(ev)) {
    ev.preventDefault()
    const id = session.dataset.mark ?? session.querySelector<HTMLElement>('[data-pin]')?.dataset.pin
    if (id !== undefined) togglePin(id, session)
    else if (pins !== undefined) say(pins ? m.markNoId : m.marksUnread)
    return
  }
  if (t.closest?.('[data-dismiss], [data-hide], [data-pin]')) return // ✓·×·리본 버튼은 버튼 자체의 click 으로 처리
  const chip = t.closest?.<HTMLElement>('[data-open]')
  if (chip && (ev.key === 'Enter' || ev.key === ' ')) {
    ev.preventDefault()
    void openSession(chip.dataset.open as string)
  }
})

orca.plugin.on('sessions.changed', sessionReads.draw)
// 살아 있다고 워커에 알린다. Orca 가 패널을 '응답 없음'으로 멈추면 이 신호가 끊기고,
// 워커는 상태 표시줄을 눌렀을 때 사이드바를 닫았다 열어 패널을 다시 띄운다
const mountedAt = Date.now()
const panelId = `${mountedAt}-${Math.random().toString(36).slice(2)}`
// 화면에 보이는지도 알린다: 안 보이면 워커가 앞 탭 빠른 확인(orca 명령)을 쉰다
const alive = () => void orca.plugin.request('panel.alive', { id: panelId, mountedAt, visible: document.visibilityState === 'visible' }).catch(() => {})
alive()
setInterval(alive, ALIVE_MS)
void orca.plugin.request('panel.locale', { locale: orca.locale }).catch(() => {})
void load()
void loadCustom()
// 다른 패널·창에서 바꾼 캐릭터도 따라간다
void loadOrder()
void loadSize()
void loadView()
void settledWithin(layoutReads.run(), LAYOUT_WAIT_MS).then(() => {
  if (layoutReady) return
  layoutReady = true
  // 받아 둔 목록을 여기서 처음 그린다 → 읽기·알림으로 온 목록과 같은 길로 감싼다 (그리다 예외가 나면 오류 글씨와 다시 읽기로 이어진다)
  sessionReads.guard(() => {
    if (loaded) return paint()
    render()
    return false // 목록을 아직 못 받았다: 그린 것이 아니다
  })
})
void foldMem.load()
// 보관·알림: 다른 패널에서 바꾼 값도 따라간다 (워커가 저장소에 쓰면 아래 구독으로 다시 읽는다)
void loadPrefs()
orca.storage.onDidChange(({ key }) => {
  if (key === PREFS_KEY) void loadPrefs()
  if (isCharacterKey(key)) void loadCustom()
  if (key === ORDER_KEY) void loadOrder()
  if (key === SIZE_KEY) void loadSize()
  if (key === VIEW_KEY) void loadView()
  if (key === LAYOUT_KEY) void layoutReads.run()
  if (key === FOLDS_KEY) void foldMem.load()
})
// 직접 고르기 (#viewPick): 색을 끄는 동안(input)은 화면에 바로 보이고, 멈추거나(VIEW_SAVE_MS) 고르기를 마치면(change) 저장한다.
// macOS 의 고르기 창은 떠 있어서 닫지 않고 진하기·← 를 누를 수 있다. 그때도 고르던 색이 남게 지금 색(view)에 바로 넣는다
document.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.id !== 'viewPick') return
  viewGen++
  useView({ color: el.value, strength: view.strength })
  clearTimeout(viewSaveTimer)
  viewSaveTimer = setTimeout(() => void saveView(view), VIEW_SAVE_MS)
})
document.addEventListener('change', (e) => {
  const el = e.target as HTMLInputElement | null
  if (el?.id === 'viewPick') void saveView(parseView({ color: el.value, strength: view.strength }))
})
// "몇 분 전" 글자만 30초마다 다시 그린다
setInterval(() => { if (loaded) render() }, 30_000)
