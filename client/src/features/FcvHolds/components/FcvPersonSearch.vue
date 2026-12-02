<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import InputText from 'primevue/inputtext'
import { getPerson, getPersons } from '../../PersonList/api/personApi.js'
import { initialSearch, mergeResults, roleLabel, searchQueries, statusLine, withRole } from '../lib/fcvHolds.js'

// Finds the person a typed name means. The sync found nobody close enough
// to suggest for most names, so this search is the main way to answer one.
// It covers every village and Dropped people, and offers only people with
// the hold's role (VG refuses anyone else).
const props = defineProps({
  hold: { type: Object, required: true },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['choose', 'chooseSeveral'])
const MAX_SEVERAL = 10 // the API's limit on a split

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

// Member holds only: a typed name can stand for several members who visited
// together. The search row carries only fullName, so each added member's
// displayName ("First Last") is fetched for the running-text line. Until it
// arrives, or if it can't be fetched, the line shows a placeholder rather than
// the "Last, First" form, which never goes in a sentence.
const several = computed(() => props.hold.role === 'member')
const added = ref([])
const isAdded = (p) => added.value.some(a => a.personId === p.personId)
async function toggle (p) {
  if (isAdded(p)) {
    added.value = added.value.filter(a => a.personId !== p.personId)
    return
  }
  if (added.value.length >= MAX_SEVERAL) return
  added.value = [...added.value, { ...p }]
  const found = await getPerson(p.personId).catch(() => null)
  const mine = added.value.find(a => a.personId === p.personId)
  if (!mine) return
  if (found?.displayName) mine.displayName = found.displayName
  else mine.nameFailed = true
}
const full = computed(() => added.value.length >= MAX_SEVERAL)
// A person not on a full list can be neither added nor, mid-list, picked.
const blocked = (p) => full.value && !isAdded(p)
const sentenceName = (a) => a.displayName ?? (a.nameFailed ? 'a member (name unavailable)' : '…')
// Once a list is being built, a click on a name adds or removes that person;
// with nothing added it matches the one person at once.
function pick (p) {
  if (several.value && added.value.length) {
    if (!blocked(p)) toggle(p)
  }
  else emit('choose', p)
}
const together = computed(() => added.value.map(sentenceName).join(', '))
watch(() => props.hold.holdId, () => { added.value = [] })

const role = computed(() => roleLabel(props.hold.role))
</script>

<template>
  <div class="person-search">
    <label :for="inputId" class="ask">Who is <strong>“{{ hold.rawName }}”</strong>?</label>
    <InputText :id="inputId" v-model="query" class="box" placeholder="First name, last name or email"
      autocomplete="off" />
    <p class="hint">Searches every village, Dropped {{ role }}s included. Only {{ role }}s are listed.</p>
    <ul class="results" :aria-busy="searching">
      <li v-for="p in results" :key="p.personId" class="row">
        <button type="button" class="pick" :disabled="busy || (several && added.length > 0 && blocked(p))" @click="pick(p)">
          <span class="name">{{ p.fullName }}</span>
          <span class="meta">{{ statusLine(p, hold.role) }}</span>
        </button>
        <button v-if="several" type="button" class="add" :class="{ on: isAdded(p) }"
          :title="isAdded(p) ? 'Take off the list' : 'Add to the members who visited together'"
          :disabled="busy || blocked(p)" @click="toggle(p)">
          {{ isAdded(p) ? 'Added' : 'Add' }}<span class="sr-only"> {{ p.fullName }}</span>
        </button>
      </li>
      <li v-if="searched && !searching && !results.length" class="none">
        No {{ role }}s match. Try the first name, part of the last name, or an email.
      </li>
    </ul>
    <div v-if="several && added.length" class="together">
      <p class="visited">Visited together: {{ together }}</p>
      <span class="removes">
        <button v-for="a in added" :key="a.personId" type="button" class="remove" :disabled="busy"
          @click="toggle(a)">Remove {{ sentenceName(a) }}</button>
      </span>
      <p v-if="full" class="hint">A report can name at most {{ MAX_SEVERAL }} members.</p>
      <button v-if="added.length >= 2" type="button" class="go" :disabled="busy" @click="emit('chooseSeveral', added)">
        Match to these {{ added.length }} members
      </button>
    </div>
  </div>
</template>

<style scoped>
.person-search { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; }
.ask { font-size: 0.95rem; }
.box { max-width: 24rem; width: 100%; }
.hint { margin: 0; font-size: 0.8rem; color: var(--p-text-muted-color); }
.results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; max-height: 15rem; overflow: auto; }
.row { display: flex; gap: 0.35rem; }
.row .pick { flex: 1; min-width: 0; }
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
.row .add { width: auto; flex: none; justify-content: center; }
.row .add.on { border-color: var(--p-primary-color); }
.together { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.75rem; }
.visited { margin: 0; font-size: 0.9rem; }
.removes { display: flex; flex-wrap: wrap; gap: 0.25rem; }
.remove { font: inherit; font-size: 0.8rem; cursor: pointer; background: none; border: 1px solid var(--p-content-border-color); border-radius: 6px; padding: 0.15rem 0.5rem; color: var(--p-text-muted-color); }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.go {
  font: inherit; cursor: pointer; border-radius: 6px; padding: 0.4rem 0.75rem;
  background: var(--p-primary-color); color: var(--p-primary-contrast-color); border: 1px solid var(--p-primary-color);
}
.go:disabled { cursor: default; opacity: 0.6; }
.results button:hover:not(:disabled) { border-color: var(--p-primary-color); }
.results button:disabled { cursor: default; opacity: 0.6; }
.meta { color: var(--p-text-muted-color); font-size: 0.85rem; }
.none { color: var(--p-text-muted-color); font-size: 0.9rem; }
</style>
