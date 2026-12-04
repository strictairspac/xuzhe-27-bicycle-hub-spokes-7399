<script setup lang="ts">
import { computed } from 'vue'
import type { Pairing, RelacingSolution, Side } from '../domain/relacing'

const props = defineProps<{ solution: RelacingSolution }>()

const size = 360
const center = size / 2
const rimRadius = 128
const flangeRadius: Record<Side, number> = { left: 42, right: 58 }
const drawOrder: Record<Pairing['status'], number> = { pending: 0, common: 1, verified: 2, installed: 3 }

const point = (radius: number, degrees: number): [number, number] => [
  center + radius * Math.cos((degrees * Math.PI) / 180),
  center + radius * Math.sin((degrees * Math.PI) / 180),
]
// 圈孔 1 号（气嘴）在正上方，顺时针编号
const rimAngle = (rim: number) => -90 + ((rim - 1) * 360) / props.solution.holes
// 法兰孔按某一有效排法的旋转量摆放
const hubAngle = (side: Side, hub: number) => -90 + ((hub - 1 + props.solution.reference[side].t) * 360) / props.solution.perSide

const pendingCount = computed(() => props.solution.pairings.filter(pairing => pairing.status === 'pending').length)
const drawPending = computed(() => pendingCount.value <= 12)

const spokes = computed(() => {
  const rows: { key: string; from: [number, number]; to: [number, number]; status: Pairing['status'] }[] = []
  for (const pairing of props.solution.pairings) {
    if (pairing.status === 'pending' && !drawPending.value) continue
    const from = point(flangeRadius[pairing.side], hubAngle(pairing.side, pairing.hub))
    for (const rim of pairing.candidates) {
      rows.push({ key: `${pairing.side}-${pairing.hub}-${rim}`, from, to: point(rimRadius, rimAngle(rim)), status: pairing.status })
    }
  }
  return rows.sort((a, b) => drawOrder[a.status] - drawOrder[b.status])
})

const rimHoles = computed(() => Array.from({ length: props.solution.holes }, (_, index) => {
  const rim = index + 1
  return { rim, at: point(rimRadius, rimAngle(rim)) }
}))
const rimLabelStep = computed(() => props.solution.holes <= 24 ? 1 : props.solution.holes <= 48 ? 2 : 4)
const rimLabels = computed(() => rimHoles.value
  .filter(hole => hole.rim === 1 || (hole.rim - 1) % rimLabelStep.value === 0)
  .map(hole => ({ ...hole, at: point(rimRadius + 15, rimAngle(hole.rim)) })))

const hubHoles = computed(() => (['left', 'right'] as Side[]).flatMap(side =>
  Array.from({ length: props.solution.perSide }, (_, index) => {
    const hub = index + 1
    return { side, hub, at: point(flangeRadius[side], hubAngle(side, hub)) }
  })))
const hubLabelStep = computed(() => props.solution.perSide <= 18 ? 1 : 2)
const hubLabels = computed(() => hubHoles.value
  .filter(hole => (hole.hub - 1) % hubLabelStep.value === 0)
  .map(hole => ({ ...hole, at: point(flangeRadius[hole.side] - 12, hubAngle(hole.side, hole.hub)) })))
</script>

<template>
  <figure class="lacing">
    <svg class="lacing-svg" :viewBox="`0 0 ${size} ${size}`" role="img" aria-label="轮组编法示意">
      <circle class="rim" :cx="center" :cy="center" :r="rimRadius" />
      <circle class="flange flange-left" :cx="center" :cy="center" :r="flangeRadius.left" />
      <circle class="flange flange-right" :cx="center" :cy="center" :r="flangeRadius.right" />
      <line v-for="spoke in spokes" :key="spoke.key" class="spoke" :class="'spoke-' + spoke.status"
        :x1="spoke.from[0]" :y1="spoke.from[1]" :x2="spoke.to[0]" :y2="spoke.to[1]" />
      <circle v-for="hole in rimHoles" :key="'rim-' + hole.rim" class="rim-dot" :class="{ valve: hole.rim === 1 }"
        :cx="hole.at[0]" :cy="hole.at[1]" :r="hole.rim === 1 ? 3.4 : 2" />
      <circle v-for="hole in hubHoles" :key="'hub-' + hole.side + hole.hub" class="hub-dot" :cx="hole.at[0]" :cy="hole.at[1]" r="2.2" />
      <text v-for="label in rimLabels" :key="'rl-' + label.rim" class="rim-label" :class="{ valve: label.rim === 1 }"
        :x="label.at[0]" :y="label.at[1]">{{ label.rim === 1 ? '1·气嘴' : label.rim }}</text>
      <text v-for="label in hubLabels" :key="'hl-' + label.side + label.hub" class="hub-label" :x="label.at[0]" :y="label.at[1]">{{ label.hub }}</text>
    </svg>
    <figcaption class="lacing-legend">
      <span><i class="swatch installed" />已装</span>
      <span><i class="swatch verified" />已核定</span>
      <span><i class="swatch common" />共有</span>
      <span><i class="swatch pending" />待补测</span>
      <small>外圈为轮圈（1 号即气嘴，顺时针编号），虚线圆为左法兰、实线圆为右法兰。</small>
      <small v-if="!drawPending">待定配对过多，图中暂不画出，先登记已装辐条。</small>
    </figcaption>
  </figure>
</template>
