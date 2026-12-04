import { checkVerified, solvable, type HoleRef } from '../domain/relacing'
import { workspace } from './state'
import { meta } from './workspace'

export interface Marking extends HoleRef { id: string; at: string }
export interface VerifiedPairing extends HoleRef { id: string; at: string; invalid?: string }
export interface RelacingState { holes: number; crosses: number; markings: Marking[]; verified: VerifiedPairing[] }

const key = meta.slug + ':relacing:v1'

export function seedRelacing(): RelacingState {
  const at = new Date().toISOString()
  return {
    holes: 32,
    crosses: 3,
    markings: [
      { id: 'M1', rim: 13, side: 'left', hub: 1, at },
      { id: 'M2', rim: 3, side: 'left', hub: 2, at },
      { id: 'M3', rim: 6, side: 'right', hub: 1, at },
      { id: 'M4', rim: 14, side: 'right', hub: 5, at },
    ],
    verified: [{ id: 'V1', rim: 10, side: 'right', hub: 3, at }],
  }
}

function cleanRef(data: unknown): data is HoleRef & { id: unknown; at: unknown; invalid?: unknown } {
  const ref = data as Marking
  return !!ref && (ref.side === 'left' || ref.side === 'right') && Number.isInteger(ref.hub) && Number.isInteger(ref.rim)
}

function read(): RelacingState | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!data || !Number.isInteger(data.holes) || !Number.isInteger(data.crosses)) return
    if (!Array.isArray(data.markings) || !Array.isArray(data.verified)) return
    const { holes, crosses } = data
    if (holes < 8 || holes > 72 || holes % 4 || crosses < 0 || crosses > 6 || 2 * crosses >= holes / 2) return
    const markings: Marking[] = []
    for (const row of data.markings) {
      if (cleanRef(row) && typeof row.id === 'string' && typeof row.at === 'string'
        && !markings.some(m => m.rim === row.rim && m.side === row.side && m.hub === row.hub)) {
        markings.push({ id: row.id, at: row.at, rim: row.rim, side: row.side, hub: row.hub })
      }
    }
    const verified: VerifiedPairing[] = []
    for (const row of data.verified) {
      if (cleanRef(row) && typeof row.id === 'string' && typeof row.at === 'string') {
        verified.push({ id: row.id, at: row.at, rim: row.rim, side: row.side, hub: row.hub, ...(typeof row.invalid === 'string' ? { invalid: row.invalid } : {}) })
      }
    }
    return { holes, crosses, markings, verified }
  } catch {
    return undefined
  }
}

export function createRelacing() {
  let current: RelacingState = read() ?? seedRelacing()
  const observers = new Set<() => void>()

  function commit(next: RelacingState) {
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      return '浏览器无法保存本次更改，请释放存储空间后重试。'
    }
    current = next
    for (const refresh of observers) refresh()
    return ''
  }

  // 标记或参数变更后重算核定效力：仍成立的照用，受影响的标上失效原因。
  // 标记本身暂时排不开时无法判定影响面，保持原核定状态，待标记修正后再算。
  function revalidate(state: RelacingState): RelacingState {
    if (!solvable(state.markings, state.holes, state.crosses)) return state
    const active = state.verified.filter(entry => !entry.invalid)
    const invalid = checkVerified(state.holes, state.crosses, state.markings, active)
    if (!invalid.length) return state
    return {
      ...state,
      verified: state.verified.map(entry => {
        const hit = invalid.find(row => row.entry === entry)
        return hit ? { ...entry, invalid: hit.reason } : entry
      }),
    }
  }

  const canEdit = () => workspace.state().role === 'operator'
  const canVerify = () => workspace.state().role !== 'reader'

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    configure(holes: number, crosses: number) {
      if (!canEdit()) return '当前身份仅可查看补辐进度。'
      if (!Number.isInteger(holes) || holes < 8 || holes > 72 || holes % 4) return '总孔数须为 8 到 72 之间 4 的倍数。'
      if (!Number.isInteger(crosses) || crosses < 0 || crosses > 6) return '交叉数须为 0 到 6 的整数。'
      if (2 * crosses >= holes / 2) return '交叉数过大，需小于单侧孔数的一半。'
      return commit(revalidate({ ...current, holes, crosses }))
    },
    addMarking(ref: HoleRef) {
      if (!canEdit()) return '当前身份仅可查看补辐进度。'
      if (!Number.isInteger(ref.rim) || ref.rim < 1 || ref.rim > current.holes) return `圈孔号须为 1 到 ${current.holes} 的整数。`
      if (!Number.isInteger(ref.hub) || ref.hub < 1 || ref.hub > current.holes / 2) return `法兰孔号须为 1 到 ${current.holes / 2} 的整数。`
      if (current.markings.some(m => m.side === ref.side && m.hub === ref.hub && m.rim === ref.rim)) return '这条标记已经登记过。'
      const marking: Marking = { ...ref, id: crypto.randomUUID(), at: new Date().toISOString() }
      return commit(revalidate({ ...current, markings: [...current.markings, marking] }))
    },
    removeMarking(id: string) {
      if (!canEdit()) return '当前身份仅可查看补辐进度。'
      return commit(revalidate({ ...current, markings: current.markings.filter(m => m.id !== id) }))
    },
    verify(ref: HoleRef) {
      if (!canVerify()) return '当前身份不可核定配对。'
      if (!Number.isInteger(ref.rim) || ref.rim < 1 || ref.rim > current.holes) return `圈孔号须为 1 到 ${current.holes} 的整数。`
      if (!Number.isInteger(ref.hub) || ref.hub < 1 || ref.hub > current.holes / 2) return `法兰孔号须为 1 到 ${current.holes / 2} 的整数。`
      if (current.markings.some(m => m.side === ref.side && m.hub === ref.hub)) return '该法兰孔已有已装辐条，无需核定。'
      const existing = current.verified.find(v => !v.invalid && v.side === ref.side && v.hub === ref.hub)
      if (existing) return existing.rim === ref.rim ? '该配对已经核定过。' : '该法兰孔已有其他核定配对，请先撤销。'
      const active = current.verified.filter(v => !v.invalid)
      const [problem] = checkVerified(current.holes, current.crosses, [...current.markings, ...active], [ref])
      if (problem) return '核定与已登记孔位冲突：' + problem.reason + '。'
      const entry: VerifiedPairing = { ...ref, id: crypto.randomUUID(), at: new Date().toISOString() }
      return commit({ ...current, verified: [...current.verified, entry] })
    },
    unverify(id: string) {
      if (!canVerify()) return '当前身份不可核定配对。'
      return commit({ ...current, verified: current.verified.filter(v => v.id !== id) })
    },
    dismissInvalid(id: string) {
      if (!canVerify()) return '当前身份不可核定配对。'
      return commit({ ...current, verified: current.verified.filter(v => v.id !== id || !v.invalid) })
    },
    reverify(id: string) {
      if (!canVerify()) return '当前身份不可核定配对。'
      const entry = current.verified.find(v => v.id === id && v.invalid)
      if (!entry) return '这条配对不存在或仍然有效。'
      const active = current.verified.filter(v => !v.invalid)
      const [problem] = checkVerified(current.holes, current.crosses, [...current.markings, ...active], [entry])
      if (problem) return '仍与当前标记冲突：' + problem.reason + '。'
      return commit({
        ...current,
        verified: current.verified.map(v => v.id === id ? { ...v, invalid: undefined, at: new Date().toISOString() } : v),
      })
    },
  }
}

export const relacing = createRelacing()
