// 이 패널에만 두는 기억 (localStorage). 저장소를 읽기 전에도 지난번 모양으로 그리려고, 또는 이 패널만의 상태라서 둔다.
// 쓸 수 없는 환경에서는 조용히 없는 것으로 친다
export function readLocal(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

/** JSON(JavaScript Object Notation)으로 적어 둔 값. 없거나 깨졌으면 null */
export function readLocalJson(key: string): unknown {
  try {
    return JSON.parse(readLocal(key) ?? 'null')
  } catch {
    return null
  }
}

export function writeLocal(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {}
}
