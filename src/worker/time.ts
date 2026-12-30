// 시계와 기다리기 (Orca 를 부르지 않는다)
/** 단조 시계(performance.now)가 있는가. 워커는 Node 에서 돌아 있다.
 *  없는 곳이라면 Orca 에서 본 완료를 스스로 내리지 않는다 (seenCheck): 벽시계의 차이로는 머문 시간을 확정하지 않는다 (시각을 맞추면 건너뛴다) */
export const hasMono = (): boolean => typeof performance === 'object' && !!performance && typeof performance.now === 'function'
/** 단조 시계 (ms). 벽시계(Date.now)와 달리 컴퓨터 시각을 맞춰도 건너뛰거나 뒤로 가지 않는다.
 *  Orca 에서 본 완료의 머문 시간과 배치 정보의 새로움은 이것으로 잰다 (시각이 앞당겨졌다고 머문 것이 되지 않게).
 *  단조 시계가 없으면 벽시계 값을 돌려주지만, 그 값으로는 아무것도 내리지 않는다 (hasMono) */
export const mono = (): number => (hasMono() ? performance.now() : Date.now())

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
