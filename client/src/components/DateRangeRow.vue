<script setup>
import { useId } from 'vue'

// The From/To window above a list: the period the list fetches. Values are
// 'YYYY-MM-DD' civil dates; '' for an open "To".
const start = defineModel('start', { type: String, default: '' })
const end = defineModel('end', { type: String, default: '' })

const id = useId()
</script>

<template>
  <div class="date-range">
    <label :for="`${id}-start`">From</label>
    <!-- .lazy: commit on change, not per keystroke-segment — typing a
         year would otherwise fire fetches for values like 0002-… -->
    <input :id="`${id}-start`" v-model.lazy="start" type="date" >
    <label :for="`${id}-end`">To</label>
    <input :id="`${id}-end`" v-model.lazy="end" type="date" >
    <small>Leave “To” empty for no upper bound.</small>
  </div>
</template>

<style scoped>
.date-range { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 1rem; }
.date-range label { color: var(--color-text-dim); font-size: 0.9rem; }
.date-range input[type="date"] { padding: 0.4rem 0.5rem; border: 1px solid var(--p-inputtext-border-color, #ccc); border-radius: 4px; background: var(--p-inputtext-background, transparent); color: inherit; }
.date-range small { color: var(--color-text-dim); }
</style>
