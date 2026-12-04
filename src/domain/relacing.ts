// 返工轮补辐试算。
// 圈孔自气嘴（1 号）起顺时针编号；法兰孔每侧自 1 起编号。
// 与长度试算同一模型：等孔数、等距孔、无偏置、左右均布，总孔数 n 为 4 的倍数，单侧 m = n/2。
// 一侧的正规编法由（旋转量 t，方向相位 σ ∈ {±1}）唯一确定：
//   法兰孔 i（0 起）→ 圈孔 2·((i + t + k·σ·(−1)^i) mod m) + p（0 起）
// 其中 k 为交叉数，p 为该侧圈孔下标的奇偶位，左右两侧奇偶相反（圈孔交错钻孔）。
// 4k ≡ 0 (mod n) 时两种相位等价，只计一种。

export type Side = 'left' | 'right'
export const sides: Side[] = ['left', 'right']
export const sideLabels: Record<Side, string> = { left: '左', right: '右' }

/** 孔位引用：圈孔、法兰孔均从 1 起编号（圈孔 1 号为气嘴孔）。 */
export interface HoleRef { side: Side; hub: number; rim: number }

export type PairingStatus = 'installed' | 'verified' | 'common' | 'pending'

export interface Pairing {
  side: Side
  hub: number
  rim: number
  candidates: number[]
  status: PairingStatus
}

export interface RelacingConflict {
  kind: 'range' | 'duplicate-rim' | 'duplicate-hub' | 'parity' | 'lacing'
  detail: string
}

export const conflictLabels: Record<RelacingConflict['kind'], string> = {
  range: '孔号超出范围',
  'duplicate-rim': '圈孔重复登记',
  'duplicate-hub': '法兰孔重复登记',
  parity: '圈孔奇偶不符',
  lacing: '排法冲突',
}

export interface RelacingSolution {
  ok: boolean
  holes: number
  crosses: number
  perSide: number
  arrangements: number
  conflicts: RelacingConflict[]
  pairings: Pairing[]
  reference: Record<Side, { t: number; parity: number }>
}

interface Config { t: number; sigma: 1 | -1 }

const mod = (value: number, base: number) => ((value % base) + base) % base

function configs(holes: number, crosses: number): Config[] {
  const perSide = holes / 2
  const sigmas: (1 | -1)[] = (4 * crosses) % holes === 0 ? [1] : [1, -1]
  return sigmas.flatMap(sigma => Array.from({ length: perSide }, (_, t) => ({ t, sigma })))
}

function rimHoleZero(cfg: Config, hubZero: number, crosses: number, perSide: number, parity: number) {
  const slot = mod(hubZero + cfg.t + crosses * cfg.sigma * (hubZero % 2 ? -1 : 1), perSide)
  return 2 * slot + parity
}

function fits(cfg: Config, ref: HoleRef, crosses: number, perSide: number, parity: number) {
  const rimZero = ref.rim - 1
  return rimZero % 2 === parity && rimHoleZero(cfg, ref.hub - 1, crosses, perSide, parity) === rimZero
}

function sideConfigs(refs: HoleRef[], holes: number, crosses: number, parity: number) {
  const perSide = holes / 2
  return configs(holes, crosses).filter(cfg => refs.every(ref => fits(cfg, ref, crosses, perSide, parity)))
}

function groupBySide(refs: HoleRef[]): Record<Side, HoleRef[]> {
  const grouped: Record<Side, HoleRef[]> = { left: [], right: [] }
  for (const ref of refs) grouped[ref.side].push(ref)
  return grouped
}

/** 全部约束下是否至少存在一种完整排法。 */
export function solvable(refs: HoleRef[], holes: number, crosses: number) {
  const bySide = groupBySide(refs)
  return [0, 1].some(parity =>
    sideConfigs(bySide.left, holes, crosses, parity).length > 0 &&
    sideConfigs(bySide.right, holes, crosses, 1 - parity).length > 0)
}

export function describeRef(ref: HoleRef) {
  return `${sideLabels[ref.side]}侧法兰孔 ${ref.hub} ↔ 圈孔 ${ref.rim}`
}

/** 在既有约束 refs 上再加 candidate 是否成立；不成立时返回原因。 */
export function explainFailure(refs: HoleRef[], candidate: HoleRef, holes: number, crosses: number): string {
  const perSide = holes / 2
  if (!Number.isInteger(candidate.rim) || candidate.rim < 1 || candidate.rim > holes) return `圈孔 ${candidate.rim} 超出 1…${holes} 范围`
  if (!Number.isInteger(candidate.hub) || candidate.hub < 1 || candidate.hub > perSide) return `法兰孔 ${candidate.hub} 超出 1…${perSide} 范围`
  if (refs.some(ref => ref.rim === candidate.rim)) return `圈孔 ${candidate.rim} 已被占用`
  if (refs.some(ref => ref.side === candidate.side && ref.hub === candidate.hub)) return `${sideLabels[candidate.side]}侧法兰孔 ${candidate.hub} 已被占用`
  const sameSide = refs.filter(ref => ref.side === candidate.side)
  if (sameSide.some(ref => (ref.rim - 1) % 2 !== (candidate.rim - 1) % 2)) return `圈孔 ${candidate.rim} 的奇偶与${sideLabels[candidate.side]}侧已登记孔位不符`
  if (!solvable([...refs, candidate], holes, crosses)) return `与已登记孔位在 ${crosses} 交叉下排不开`
  return ''
}

/** 逐条校验已核定配对在当前标记与参数下是否仍然成立，返回失效项及原因。 */
export function checkVerified<T extends HoleRef>(holes: number, crosses: number, markings: HoleRef[], verified: T[]): { entry: T; reason: string }[] {
  const invalid: { entry: T; reason: string }[] = []
  const accepted: HoleRef[] = [...markings]
  for (const entry of verified) {
    const reason = explainFailure(accepted, entry, holes, crosses)
    if (reason) invalid.push({ entry, reason })
    else accepted.push(entry)
  }
  return invalid
}

/**
 * 试排返工轮：已装标记与已核定配对为硬约束，枚举两侧全部正规编法。
 * 每个圈孔、每个法兰孔只配一次；已装的照留。
 * 多种排法都合得上时，各排法一致的配对为共有配对，其余为待补测。
 */
export function solveRelacing(holes: number, crosses: number, markings: HoleRef[], verified: HoleRef[]): RelacingSolution {
  const perSide = holes / 2
  const conflicts: RelacingConflict[] = []
  const reference: RelacingSolution['reference'] = { left: { t: 0, parity: 0 }, right: { t: 0, parity: 1 } }
  const fail = (): RelacingSolution => ({ ok: false, holes, crosses, perSide, arrangements: 0, conflicts, pairings: [], reference })

  for (const ref of markings) {
    if (!Number.isInteger(ref.rim) || ref.rim < 1 || ref.rim > holes) {
      conflicts.push({ kind: 'range', detail: `${describeRef(ref)}：圈孔超出 1…${holes} 范围。` })
    } else if (!Number.isInteger(ref.hub) || ref.hub < 1 || ref.hub > perSide) {
      conflicts.push({ kind: 'range', detail: `${describeRef(ref)}：法兰孔超出 1…${perSide} 范围。` })
    }
  }
  for (let a = 0; a < markings.length; a++) {
    for (let b = a + 1; b < markings.length; b++) {
      const x = markings[a]
      const y = markings[b]
      if (x.rim === y.rim) conflicts.push({ kind: 'duplicate-rim', detail: `圈孔 ${x.rim} 被重复登记：${describeRef(x)} 与 ${describeRef(y)}。` })
      if (x.side === y.side && x.hub === y.hub) conflicts.push({ kind: 'duplicate-hub', detail: `${sideLabels[x.side]}侧法兰孔 ${x.hub} 被重复登记：圈孔 ${x.rim} 与圈孔 ${y.rim}。` })
    }
  }

  const marked = groupBySide(markings)
  const uniformParity = (refs: HoleRef[]) => refs.length && new Set(refs.map(ref => (ref.rim - 1) % 2)).size === 1
    ? (refs[0].rim - 1) % 2
    : undefined
  for (const side of sides) {
    const refs = marked[side]
    if (refs.length > 1 && uniformParity(refs) === undefined) {
      const odd = refs.find(ref => (ref.rim - 1) % 2 === 1) ?? refs[0]
      const even = refs.find(ref => (ref.rim - 1) % 2 === 0) ?? refs[0]
      conflicts.push({ kind: 'parity', detail: `${sideLabels[side]}侧标记落在两类圈孔上：圈孔 ${odd.rim}（奇数号）与圈孔 ${even.rim}（偶数号）不可能同属一侧。` })
    }
  }
  const leftParity = uniformParity(marked.left)
  const rightParity = uniformParity(marked.right)
  if (leftParity !== undefined && rightParity !== undefined && leftParity === rightParity) {
    conflicts.push({ kind: 'parity', detail: '左右两侧的标记落在同类圈孔上，轮圈两侧孔位应当交错。' })
  }
  if (conflicts.length) return fail()

  // 同侧标记在同一交叉数下两两排不开时逐对指出（基础数据干净后才做排法分析）
  for (const side of sides) {
    const refs = marked[side]
    if (refs.length < 2 || uniformParity(refs) === undefined) continue
    const parity = uniformParity(refs) as number
    if (sideConfigs(refs, holes, crosses, parity).length) continue
    const sets = refs.map(ref => sideConfigs([ref], holes, crosses, parity))
    let reported = 0
    for (let a = 0; a < refs.length && reported < 4; a++) {
      for (let b = a + 1; b < refs.length && reported < 4; b++) {
        const shared = sets[a].some(ca => sets[b].some(cb => ca.t === cb.t && ca.sigma === cb.sigma))
        if (!shared) {
          conflicts.push({ kind: 'lacing', detail: `${sideLabels[side]}侧：${describeRef(refs[a])} 与 ${describeRef(refs[b])} 在 ${crosses} 交叉下排不开。` })
          reported++
        }
      }
    }
    if (!reported) conflicts.push({ kind: 'lacing', detail: `${sideLabels[side]}侧标记在 ${crosses} 交叉下排不开，请核对孔号与交叉数。` })
  }
  if (conflicts.length) return fail()

  // 已核定配对须与已装标记相容；不相容的由调用方标记失效，这里防御性剔除
  const dropped = new Set(checkVerified(holes, crosses, markings, verified).map(row => row.entry))
  const activeVerified = verified.filter(entry => !dropped.has(entry))
  const constraints = groupBySide([...markings, ...activeVerified])

  const sideParity = (side: Side) => constraints[side].length ? (constraints[side][0].rim - 1) % 2 : undefined
  const left = sideParity('left')
  const right = sideParity('right')
  const assignment = left ?? (right !== undefined ? 1 - right : undefined)

  let arrangements: number
  const viable: Record<Side, Config[]> = { left: [], right: [] }
  if (assignment === undefined) {
    const full = configs(holes, crosses)
    viable.left = full
    viable.right = full
    arrangements = 2 * full.length * full.length
  } else {
    viable.left = sideConfigs(constraints.left, holes, crosses, assignment)
    viable.right = sideConfigs(constraints.right, holes, crosses, 1 - assignment)
    if (!viable.left.length || !viable.right.length) {
      conflicts.push({ kind: 'lacing', detail: '已登记孔位在当前交叉数下排不开，请核对孔号与交叉数。' })
      return fail()
    }
    arrangements = viable.left.length * viable.right.length
    reference.left = { t: viable.left[0].t, parity: assignment }
    reference.right = { t: viable.right[0].t, parity: 1 - assignment }
  }

  const pairings: Pairing[] = []
  for (const side of sides) {
    const parities = assignment === undefined
      ? (side === 'left' ? [0, 1] : [1, 0])
      : [side === 'left' ? assignment : 1 - assignment]
    for (let hubZero = 0; hubZero < perSide; hubZero++) {
      const hub = hubZero + 1
      const installed = markings.find(ref => ref.side === side && ref.hub === hub)
      const confirmed = activeVerified.find(ref => ref.side === side && ref.hub === hub)
      const candidates = [...new Set(parities.flatMap(parity =>
        viable[side].map(cfg => rimHoleZero(cfg, hubZero, crosses, perSide, parity) + 1)))].sort((a, b) => a - b)
      if (installed) pairings.push({ side, hub, rim: installed.rim, candidates: [installed.rim], status: 'installed' })
      else if (confirmed) pairings.push({ side, hub, rim: confirmed.rim, candidates: [confirmed.rim], status: 'verified' })
      else pairings.push({ side, hub, rim: candidates[0], candidates, status: candidates.length === 1 ? 'common' : 'pending' })
    }
  }
  return { ok: true, holes, crosses, perSide, arrangements, conflicts, pairings, reference }
}
