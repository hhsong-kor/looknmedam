// 저장소에 두는 설정 하나를 읽고, 화면에 쓰고, 저장한다 (look.ts 의 순서·크기·색·목록 모양이 쓴다)
import { latestRead } from '../groups'

/** use: 값을 검사해 화면에 쓴다. save: 화면을 먼저 바꾸고 저장한다 (못 저장해도 화면은 고른 대로 둔다).
 *  읽기는 어느 설정이든 latestRead 를 따른다:
 *  - 겹친 읽기는 마지막에 시작한 것만 쓴다 (거꾸로 끝나도 옛 값이 남지 않는다)
 *  - 읽는 사이에 사람이 값을 바꿨으면(save, reads.drop) 읽은 값을 버린다 (느린 읽기가 방금 고른 값을 덮지 않는다)
 *  - 못 읽으면 지금 값을 그대로 둔다 (기본값으로 되돌려 그리지 않는다) */
export function storedSetting<T>(key: string, use: (v: unknown) => void) {
  const reads = latestRead(() => orca.storage.get(key), use)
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
