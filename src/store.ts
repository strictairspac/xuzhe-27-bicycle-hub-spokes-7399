import { defineStore } from 'pinia'
import { shallowRef } from 'vue'
import { workspace } from './core/state'
import { relacing } from './core/relacing'

export const useWorkspace = defineStore('workspace', () => {
  const state = shallowRef(workspace.state())
  workspace.subscribe(() => { state.value = workspace.state() })
  return { state }
})

export const useRelacing = defineStore('relacing', () => {
  const state = shallowRef(relacing.state())
  relacing.subscribe(() => { state.value = relacing.state() })
  return { state }
})

export { workspace, relacing }
