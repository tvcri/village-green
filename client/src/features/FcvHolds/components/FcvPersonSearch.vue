<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import InputText from 'primevue/inputtext'
import { getPersons } from '../../PersonList/api/personApi.js'
import { initialSearch, mergeResults, roleLabel, searchQueries, statusLine, withRole } from '../lib/fcvHolds.js'

// Finds the person a typed name means. The sync found nobody close enough
// to suggest for most names, so this search is the main way to answer one.
// It covers every village and Dropped people, and offers only people with
// the hold's role (VG refuses anyone else).
const props = defineProps({
  hold: { type: Object, required: true },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['choose'])

const inputId = computed(() => `fcv-search-${props.hold.holdId}`)
const query = ref(initialSearch(props.hold))
const results = ref([])
const searching = ref(false)
const searched = ref(false)

let seq = 0
let timer = null
async function run () {
  const queries = searchQueries(query.value)
  const mine = ++seq
  if (!queries.length) {
    results.value = []
    searched.value = false
    return
  }
  searching.value = true
  try {
    const lists = await Promise.all(queries.map(q => getPersons(q)))
    if (mine === seq) results.value = withRole(mergeResults(lists), props.hold.role).slice(0, 20)
  }
  catch {
    if (mine === seq) results.value = []
  }
  finally {
    if (mine === seq) {
      searching.value = false
      searched.value = true
    }
  }
}
watch(query, () => {
  clearTimeout(timer)
  timer = setTimeout(run, 250)
})
// The card is reused across holds: a new hold always gets a fresh search,
// even when its starting text matches the last one (the role may differ).
watch(() => props.hold.holdId, () => {
  clearTimeout(timer)
  results.value = []
  searched.value = false
  const next = initialSearch(props.hold)
  if (query.value === next) run()
  else query.value = next
})
onMounted(run)

const role = computed(() => roleLabel(props.hold.role))
</script>

<template>
  <div class="person-search">
    <label :for="inputId" class="ask">Who is <strong>“{{ hold.rawName }}”</strong>?</label>
    <InputText :id="inputId" v-model="query" class="box" placeholder="First name, last name or email"
      autocomplete="off" />
    <p class="hint">Searches every village, Dropped {{ role }}s included. Only {{ role }}s are listed.</p>
    <ul class="results" :aria-busy="searching">
      <li v-for="p in results" :key="p.personId">
        <button type="button" :disabled="busy" @click="emit('choose', p)">
          <span class="name">{{ p.fullName }}</span>
          <span class="meta">{{ statusLine(p, hold.role) }}</span>
        </button>
      </li>
      <li v-if="searched && !searching && !results.length" class="none">
        No {{ role }}s match. Try the first name, part of the last name, or an email.
      </li>
    </ul>
  </div>
</template>

<style scoped>
.person-search { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
.ask { font-size: 0.95rem; }
.box { max-width: 24rem; width: 100%; }
.hint { margin: 0; font-size: 0.8rem; color: var(--p-text-muted-color); }
.results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; max-height: 15rem; overflow: auto; }
.results button {
  width: 100%;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 1rem;
  text-align: left;
  font: inherit;
  background: var(--p-content-background);
  color: var(--p-content-color);
  border: 1px solid var(--p-content-border-color);
  border-radius: 6px;
  padding: 0.4rem 0.65rem;
  cursor: pointer;
}
.results button:hover:not(:disabled) { border-color: var(--p-primary-color); }
.results button:disabled { cursor: default; opacity: 0.6; }
.meta { color: var(--p-text-muted-color); font-size: 0.85rem; }
.none { color: var(--p-text-muted-color); font-size: 0.9rem; }
</style>
