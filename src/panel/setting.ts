// 저장소에 두는 설정 하나를 읽고, 화면에 쓰고, 저장한다 (look.ts 의 순서·크기·색·목록 모양이 쓴다)
import type { latestRead } from '../groups'

/** 저장소를 읽는 방법. 읽기가 겹치거나, 읽는 사이에 사람이 값을 바꾸거나, 못 읽었을 때를 정한다.
 *  run: 읽어서 쓴다. drop: 사람이 값을 바꿨다 → 지금 읽는 중인 값은 더 옛것이다 */
type HowToRead = typeof latestRead

/** 읽을 때마다 온 대로 쓴다. 못 읽으면 지금 값을 그대로 둔다 (기본값으로 되돌리지 않는다).
 *  keepOwn: 읽는 사이에 이 패널이 값을 바꿨으면 읽은 값을 버린다 (그 저장이 다시 알려 온다).
 *  failed: 못 읽으면 이 값을 쓴다 */
export const plainRead = (on: { keepOwn?: boolean; failed?: unknown } = {}): HowToRead => (read, use) => {
  let changes = 0
  return {
    async run() {
      const from = changes
      let saved: unknown
      try {
        saved = await read()
      } catch {
        if (!('failed' in on)) return
        saved = on.failed
      }
      if (on.keepOwn && from !== changes) return
      use(saved)
    },
    drop() {
      changes++
    }
  }
}

/** use: 값을 검사해 화면에 쓴다. save: 화면을 먼저 바꾸고 저장한다 (못 저장해도 화면은 고른 대로 둔다) */
export function storedSetting<T>(key: string, use: (v: unknown) => void, how: HowToRead = plainRead()) {
  const reads = how(() => orca.storage.get(key), use)
  return {
    reads,
    load: reads.run,
    async save(next: T): Promise<void> {
      reads.drop()
      use(next)
      await orca.storage.set(key, next as never).catch(() => {})
    }
  }
}
