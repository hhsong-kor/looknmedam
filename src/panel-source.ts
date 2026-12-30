// 테스트용: 패널 코드(src/panel.ts 와 src/panel/)를 글자로 이어 붙여 읽는다.
// 패널은 화면 요소가 있어야 돌아서, 테스트는 코드에 그 규칙이 남아 있는지를 글자로 본다
// @ts-expect-error 플러그인 타입에는 Node 가 없지만 orca plugin test 는 Node 에서 돈다
import { readdirSync, readFileSync } from 'node:fs'

const read = (f: string): string => readFileSync(new URL(f, import.meta.url), 'utf8')

export function panelSource(): string {
  const parts = (readdirSync(new URL('./panel/', import.meta.url)) as string[]).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts')).sort()
  return ['./panel.ts', ...parts.map((f) => `./panel/${f}`)].map(read).join('\n')
}

/** 패널 파일 하나 (src/panel/ 아래의 이름). 규칙이 그 파일에 있어야 할 때 쓴다: 같은 글자가 다른 파일에 있어도 통과하지 않게 */
export const panelFile = (name: string): string => read(`./panel/${name}`)
