// 시계, 타이머, 차례 (Orca 를 부르지 않는다)

/** 단조 시계(performance.now)가 있는가. 워커는 Node 에서 돌아 있다.
 *  없는 곳이라면 Orca 에서 본 완료를 스스로 내리지 않는다 (seenCheck): 벽시계의 차이로는 머문 시간을 확정하지 않는다 (시각을 맞추면 건너뛴다) */
export const hasMono = (): boolean => typeof performance === 'object' && !!performance && typeof performance.now === 'function'
/** 단조 시계 (ms). 벽시계(Date.now)와 달리 컴퓨터 시각을 맞춰도 건너뛰거나 뒤로 가지 않는다.
 *  Orca 에서 본 완료의 머문 시간과 배치 정보의 새로움은 이것으로 잰다 (시각이 앞당겨졌다고 머문 것이 되지 않게).
 *  단조 시계가 없으면 벽시계 값을 돌려주지만, 그 값으로는 아무것도 내리지 않는다 (hasMono) */
export const mono = (): number => (hasMono() ? performance.now() : Date.now())

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** 타이머를 하나만 두는 자리. set 은 앞서 맞춘 것을 버리고 새로 맞춘다 (둔 것을 지키려면 부르는 쪽이 pending 을 먼저 본다).
 *  unref: 이 타이머 때문에 프로세스가 끝나지 못하는 일이 없게 (테스트가 실패해 deactivate 가 안 불려도) */
export function timerSlot({ unref = false } = {}) {
  let timer: ReturnType<typeof setTimeout> | null = null
  let stopped = false
  const clear = (): void => {
    if (timer) clearTimeout(timer)
    timer = null
  }
  return {
    get pending(): boolean {
      return timer !== null
    },
    set(run: () => void, ms: number): void {
      clear()
      if (stopped) return
      timer = setTimeout(() => {
        timer = null
        run()
      }, ms)
      if (unref) (timer as { unref?: () => void }).unref?.()
    },
    clear,
    /** 워커가 끝난다: 맞춰 둔 것을 버리고 더는 맞추지 않는다 */
    stop(): void {
      clear()
      stopped = true
    }
  }
}

/** 일을 온 차례대로 하나씩 돌린다. 앞의 일이 실패해도 다음 일은 돌고, 실패는 그 일을 시킨 쪽이 받는다 */
export function inTurn() {
  let last: Promise<unknown> = Promise.resolve()
  return {
    run<T>(work: () => Promise<T>): Promise<T> {
      const run = last.then(work)
      last = run.catch(() => {})
      return run
    },
    /** 지금까지 시킨 일이 끝날 때까지 (실패하지 않는다) */
    idle: (): Promise<unknown> => last
  }
}
