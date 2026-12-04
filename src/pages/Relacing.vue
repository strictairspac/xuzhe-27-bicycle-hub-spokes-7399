<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { meta, rowTime } from '../core/workspace'
import type { InputValue } from '../core/types'
import { conflictLabels, sideLabels, solveRelacing, type Pairing, type Side } from '../domain/relacing'
import { relacing, useRelacing, useWorkspace } from '../store'
import LacingDiagram from '../components/LacingDiagram.vue'
import MetricsStrip from '../components/MetricsStrip.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useRelacing()
const main = useWorkspace()
const configError = ref('')
const markingError = ref('')
const actionError = ref('')
const configForm = reactive<{ holes: InputValue; crosses: InputValue }>({ holes: app.state.holes, crosses: app.state.crosses })
const markingForm = reactive<{ rim: InputValue; side: string; hub: InputValue }>({ rim: '', side: 'left', hub: '' })

const canEdit = computed(() => main.state.role === 'operator')
const canVerify = computed(() => main.state.role !== 'reader')
const solution = computed(() => solveRelacing(app.state.holes, app.state.crosses, app.state.markings, app.state.verified.filter(entry => !entry.invalid)))
const invalidList = computed(() => app.state.verified.filter(entry => entry.invalid))
const determined = computed(() => solution.value.pairings.filter(pairing => pairing.candidates.length === 1))
const pending = computed(() => solution.value.pairings.filter(pairing => pairing.candidates.length > 1))
const countOf = (status: Pairing['status']) => solution.value.pairings.filter(pairing => pairing.status === status).length

const headline = computed(() => {
  if (!solution.value.ok) return `排不开：${solution.value.conflicts.length} 处冲突待处理`
  if (pending.value.length) return `共有配对可先装，${pending.value.length} 根待补测`
  return '全部孔位配对已确定'
})
const summary = computed(() => {
  if (!solution.value.ok) return '已装标记彼此矛盾，请先修正左侧的孔位标记。'
  if (!app.state.markings.length) return '先登记返工轮上仍在位的辐条（圈孔、法兰侧、法兰孔号），再按原交叉数试排其余孔位。'
  return `按 ${app.state.crosses} 交叉试排：每个圈孔、每个法兰孔只配一次，已装辐条保持不动。`
})
const metrics = computed(() => [
  { label: '有效排法', value: `${solution.value.arrangements} 种`, detail: `${app.state.crosses} 交叉 · 单侧 ${solution.value.perSide} 孔` },
  { label: '确定配对', value: `${determined.value.length} 根`, detail: `已装 ${countOf('installed')} · 已核定 ${countOf('verified')} · 共有 ${countOf('common')}` },
  { label: '待补测', value: `${pending.value.length} 根`, detail: '各排法分歧，需实物核对' },
  { label: '已失效', value: `${invalidList.value.length} 根`, detail: '失效配对别再拿去装' },
])

const statusLabels: Record<Pairing['status'], string> = { installed: '已装', verified: '已核定', common: '共有', pending: '待补测' }
const statusTones: Record<Pairing['status'], 'good' | 'warn' | 'neutral'> = { installed: 'good', verified: 'good', common: 'neutral', pending: 'warn' }

function submitConfig() {
  configError.value = relacing.configure(Number(configForm.holes), Number(configForm.crosses))
}
function addMarking() {
  markingError.value = relacing.addMarking({ rim: Number(markingForm.rim), side: markingForm.side as Side, hub: Number(markingForm.hub) })
  if (!markingError.value) {
    markingForm.rim = ''
    markingForm.hub = ''
  }
}
function removeMarking(id: string) {
  markingError.value = relacing.removeMarking(id)
}
function verify(pairing: Pairing, rim: number) {
  actionError.value = relacing.verify({ side: pairing.side, hub: pairing.hub, rim })
}
function unverify(pairing: Pairing) {
  const entry = app.state.verified.find(item => !item.invalid && item.side === pairing.side && item.hub === pairing.hub)
  if (entry) actionError.value = relacing.unverify(entry.id)
}
function reverify(id: string) {
  actionError.value = relacing.reverify(id)
}
function dismiss(id: string) {
  actionError.value = relacing.dismissInvalid(id)
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[4]" hint="登记返工轮上仍在位的辐条，按原交叉数试排其余孔位。多种排法都合得上时先给出共有配对，其余留待补测。" />
    <div class="work-grid">
      <div class="result-stack">
        <section class="panel">
          <h2>轮组与编法</h2>
          <form class="form-grid compact" novalidate @submit.prevent="submitConfig">
            <label class="field"><span>圈鼓总孔数</span><input v-model="configForm.holes" type="number" min="8" max="72" step="4" :disabled="!canEdit" /></label>
            <label class="field"><span>原编法交叉数</span><input v-model="configForm.crosses" type="number" min="0" max="6" step="1" :disabled="!canEdit" /></label>
            <div class="actions form-wide"><AppButton primary type="submit" :disabled="!canEdit">更新参数</AppButton></div>
          </form>
          <p><small>圈孔自气嘴（1 号）起顺时针编号，法兰孔每侧 1…{{ solution.perSide }}。改动参数后，受影响的核定配对失效并重算，其余已核定的照用。</small></p>
          <p v-if="configError" class="feedback" role="alert">{{ configError }}</p>
        </section>
        <section class="panel">
          <h2>已装辐条标记</h2>
          <form class="form-grid compact" novalidate @submit.prevent="addMarking">
            <label class="field"><span>圈孔号<small>1 = 气嘴</small></span><input v-model="markingForm.rim" type="number" min="1" :max="app.state.holes" step="1" :disabled="!canEdit" /></label>
            <label class="field"><span>法兰侧</span><select v-model="markingForm.side" :disabled="!canEdit">
              <option value="left">左</option><option value="right">右</option>
            </select></label>
            <label class="field"><span>法兰孔号</span><input v-model="markingForm.hub" type="number" min="1" :max="solution.perSide" step="1" :disabled="!canEdit" /></label>
            <div class="actions form-wide"><AppButton primary type="submit" :disabled="!canEdit">登记标记</AppButton></div>
          </form>
          <p v-if="markingError" class="feedback" role="alert">{{ markingError }}</p>
          <div v-if="app.state.markings.length" class="table-scroll marking-table">
            <table>
              <thead><tr><th>圈孔</th><th>法兰侧</th><th>法兰孔</th><th>登记时间</th><th /></tr></thead>
              <tbody>
                <tr v-for="marking in app.state.markings" :key="marking.id">
                  <td>{{ marking.rim }}</td>
                  <td>{{ sideLabels[marking.side] }}</td>
                  <td>{{ marking.hub }}</td>
                  <td>{{ rowTime(marking.at) }}</td>
                  <td><AppButton class="small-button" :disabled="!canEdit" @click="removeMarking(marking.id)">删除</AppButton></td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else>还没有登记已装辐条。</p>
        </section>
      </div>
      <div class="result-stack">
        <section class="panel">
          <h2>{{ headline }}</h2>
          <p>{{ summary }}</p>
          <MetricsStrip :metrics="metrics" />
        </section>
        <section v-if="!solution.ok" class="panel">
          <h2>排不开的孔位</h2>
          <ul class="findings">
            <li v-for="(conflict, index) in solution.conflicts" :key="index">
              <div><h3>{{ conflictLabels[conflict.kind] }}</h3><p>{{ conflict.detail }}</p></div>
              <StatusPill tone="warn">冲突</StatusPill>
            </li>
          </ul>
        </section>
        <template v-else>
          <section class="panel"><h2>编法示意</h2><LacingDiagram :solution="solution" /></section>
          <section class="panel">
            <h2>确定配对</h2>
            <p>各种排法下都一致的配对，可按表装车。</p>
            <div class="table-scroll">
              <table>
                <thead><tr><th>法兰侧</th><th>法兰孔</th><th>圈孔</th><th>来源</th><th /></tr></thead>
                <tbody>
                  <tr v-for="pairing in determined" :key="pairing.side + pairing.hub">
                    <td>{{ sideLabels[pairing.side] }}</td>
                    <td>{{ pairing.hub }}</td>
                    <td>{{ pairing.rim }}</td>
                    <td><StatusPill :tone="statusTones[pairing.status]">{{ statusLabels[pairing.status] }}</StatusPill></td>
                    <td>
                      <AppButton v-if="pairing.status === 'common'" class="small-button" :disabled="!canVerify" @click="verify(pairing, pairing.rim)">核定</AppButton>
                      <AppButton v-else-if="pairing.status === 'verified'" class="small-button" :disabled="!canVerify" @click="unverify(pairing)">撤销</AppButton>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <section v-if="pending.length" class="panel">
            <h2>待补测配对</h2>
            <p>下列法兰孔在不同排法下落入不同圈孔，实物量准后选定其一。</p>
            <div class="table-scroll">
              <table>
                <thead><tr><th>法兰侧</th><th>法兰孔</th><th>候选圈孔</th><th>补测核定</th></tr></thead>
                <tbody>
                  <tr v-for="pairing in pending" :key="pairing.side + pairing.hub">
                    <td>{{ sideLabels[pairing.side] }}</td>
                    <td>{{ pairing.hub }}</td>
                    <td>{{ pairing.candidates.length > 4 ? `该侧 ${pairing.candidates.length} 个圈孔皆有可能` : pairing.candidates.join(' 或 ') }}</td>
                    <td>
                      <span v-if="pairing.candidates.length <= 2" class="pairing-actions">
                        <AppButton v-for="rim in pairing.candidates" :key="rim" class="small-button" :disabled="!canVerify" @click="verify(pairing, rim)">定为 {{ rim }}</AppButton>
                      </span>
                      <small v-else>先登记该侧已装辐条</small>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </template>
        <section v-if="invalidList.length" class="panel">
          <h2>已失效配对</h2>
          <p>孔位标记变更后不再成立的核定配对，别再拿去装；实物复测后可重新核定。</p>
          <ul class="findings">
            <li v-for="entry in invalidList" :key="entry.id">
              <div>
                <h3>{{ sideLabels[entry.side] }}侧法兰孔 {{ entry.hub }} → 圈孔 {{ entry.rim }}</h3>
                <p>{{ entry.invalid }}</p>
              </div>
              <div class="actions">
                <StatusPill tone="warn">勿装</StatusPill>
                <AppButton class="small-button" :disabled="!canVerify" @click="reverify(entry.id)">重新核定</AppButton>
                <AppButton class="small-button" :disabled="!canVerify" @click="dismiss(entry.id)">移除</AppButton>
              </div>
            </li>
          </ul>
        </section>
        <p v-if="actionError" class="feedback" role="alert">{{ actionError }}</p>
      </div>
    </div>
  </main>
</template>
