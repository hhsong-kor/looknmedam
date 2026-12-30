// 시작할 때 저장해 둔 것을 읽는다: 기록(store.ts), 업데이트 소식, 언어, 설정
import { langOf } from '../i18n'
import { PLUGIN_VERSION } from '../report'
import { bootNotice, SEEN_KEY } from '../update'
import type { Core } from './core'
import type { Prefs } from './prefs'
import type { Store } from './store'

/** 패널이 알려 준 Orca UI 언어 (워커에는 언어 정보가 없다) */
export const LOCALE = 'locale'

export type Boot = ReturnType<typeof startBoot>

export function startBoot(core: Core, { unloaded, load, settleBoot }: Store, { readPrefs }: Prefs) {
  const { orca, logError } = core
  /** 저장해 둔 Orca locale 문자열, 패널이 이번 실행에서 언어를 알려 줬는지 */
  let savedLocale: string | null = null
  let panelLocaleSet = false
  /** 저장해 둔 표시를 다 읽기 전에 온 이벤트. 바로 처리하면 그 줄이 저장한 표시를 모른 채 생겨 표시가 지워진다
   *  → 모아 두었다가 읽은 뒤에 온 순서대로 처리한다 (다 읽은 뒤에는 null) */
  let early: (() => void)[] | null = []
  const boot = Promise.allSettled([
    ...[...unloaded].map(load),
    // 업데이트 소식: 본 버전과 언어 저장값을 함께 읽어 정한다. 언어는 패널 요청이 boot 뒤에 쓰므로 처음 설치와 섞이지 않는다.
    // 못 읽으면 띄우지도 적지도 않는다 (다음 시작 때 다시 정한다)
    Promise.all([orca.storage.get(SEEN_KEY), orca.storage.get(LOCALE)]).then(async ([seen, saved]) => {
      const d = bootNotice(seen, typeof saved === 'string', PLUGIN_VERSION)
      core.updateNotice = d.show ? PLUGIN_VERSION : null
      if (d.write) await orca.storage.set(SEEN_KEY, d.write).catch(() => {})
    }),
    orca.storage.get(LOCALE).then((v) => {
      if (typeof v !== 'string') return
      savedLocale = v
      if (!panelLocaleSet) core.lang = langOf(v) // 패널이 먼저 알려 줬으면 그 값이 최신이다
    }),
    // 보관·알림 설정. 저장소를 못 읽으면 기본값으로 돌면서 다시 읽기(sync)마다 다시 읽어 본다 (rereadPrefs)
    readPrefs()
  ])
    // allSettled: 하나를 못 읽어도 나머지를 다 읽은 뒤에 넘어간다 (하나가 실패하자마자 넘어가면, 늦게 읽힌 표시가 적용되지 못하고 지워진다)
    .then(() => {
      settleBoot()
      const queued = early ?? []
      early = null
      for (const run of queued) {
        try {
          run()
        } catch (e) {
          logError(`이벤트 처리 실패: ${(e as Error).message}`)
        }
      }
    })

  /** 저장해 둔 표시를 다 읽기 전이면 그 일을 모아 두고 true */
  const defer = (run: () => void): boolean => {
    early?.push(run)
    return early !== null
  }
  /** 패널이 Orca UI 언어를 알려 줬다. changed: 언어가 바뀌었을 때 할 일 */
  const useLocale = async (locale: string, changed: () => void): Promise<void> => {
    panelLocaleSet = true
    const next = langOf(locale)
    if (next !== core.lang) {
      core.lang = next
      changed()
    }
    await boot // 저장값을 읽은 뒤에 비교해야 재시작 직후 같은 값을 또 쓰거나 다른 값을 빠뜨리지 않는다
    if (locale !== savedLocale) {
      savedLocale = locale
      void orca.storage.set(LOCALE, locale).catch(() => {})
    }
  }
  return { done: boot, defer, useLocale }
}
