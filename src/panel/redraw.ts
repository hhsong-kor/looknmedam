// 다시 그리기와 목록 다시 읽기. 그 일은 panel.ts 가 맡고(connect), 부르는 쪽은 여러 파일이다
let parts: { render(): void; load(): Promise<void> }
/** panel.ts 가 시작할 때 한 번 잇는다 */
export const connect = (p: typeof parts): void => {
  parts = p
}
/** 지금 아는 것으로 화면을 다시 그린다 */
export const render = (): void => parts.render()
/** 목록을 다시 읽는다 */
export const load = (): Promise<void> => parts.load()
