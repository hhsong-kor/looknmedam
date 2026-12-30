// 보관·알림 설정. 값은 워커가 플러그인 저장소에 갖는다 (prefs.get·prefs.set)
import { parsePrefs, PREF_KEYS, type Prefs } from '../custom'
import { render } from './redraw'

/** 보관·알림 (워커가 플러그인 저장소에 둔 값). 워커에서 한 번도 못 읽으면 null 이고, 설정 화면에서 그 두 부분만 빠진다 */
export let prefs: Prefs | null = null
/** 저장 중인 값 수. 그 사이 읽은 값은 옛 값일 수 있어 버리고, 마지막 저장이 끝나면 다시 읽는다 */
let prefSaving = 0
/** 읽기·저장을 시작할 때마다 오른다. 읽기가 끝났을 때 번호가 달라져 있으면 그 사이 더 새로운 읽기·저장이 시작된 것이라 버린다
 *  (늦게 도착한 옛 값이 화면을 덮지 않게) */
let prefGen = 0
/** 마지막으로 읽어 온 값. 그 뒤의 읽기가 한 번 실패해도 이 값으로 그린다 (처음부터 못 읽으면 null) */
let prefsRead: Prefs | null = null

export async function loadPrefs(): Promise<void> {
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
export async function savePref(key: (typeof PREF_KEYS)[number], value: number | boolean): Promise<void> {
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
