import { ref, watch } from 'vue'
import { useAsyncState } from '../../../shared/composables/useAsyncState.js'
import { dateToServiceDate } from '../../ServiceRequestList/lib/timeFields.js'

// visitDate is a wall-clock civil date; do the arithmetic on the UTC calendar
// so no local timezone can shift the boundary by a day.
const shiftDays = (isoDate, days) => {
  const [y, m, d] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d) + days * 86400000).toISOString().slice(0, 10)
}

/**
 * Date-window state and the single fetch behind a Friends list, on the model
 * of useServiceRequestWindow: the window (and, for the Hub list, the village)
 * is the only server-side narrowing; member/volunteer/contact/activity
 * filtering is client-side in useFriendFilters.
 *
 * @param {object} opts
 * @param {(params: {dateStart: string, dateEnd: string|undefined}) => Promise<Array>} opts.fetcher
 * @param {() => boolean} [opts.canFetch] when false, no request is made and the last rows are kept
 * @param {number} [opts.windowDays] size of the default lookback
 * @param {string} [opts.today] 'YYYY-MM-DD' override for tests
 */
export function useFriendWindow ({ fetcher, canFetch, windowDays = 30, today = dateToServiceDate(new Date()) }) {
  const windowStart = ref(shiftDays(today, -windowDays))
  const windowEnd = ref('') // '' = unbounded

  const asyncState = useAsyncState(
    () => fetcher({ dateStart: windowStart.value, dateEnd: windowEnd.value || undefined }),
    { immediate: false }
  )

  const fetchRows = () => {
    if (canFetch && !canFetch()) return Promise.resolve(null)
    // A cleared "From" means no window: drop the rows rather than show (or
    // export) a period the user is no longer looking at.
    if (!windowStart.value) {
      asyncState.state.value = null
      return Promise.resolve(null)
    }
    return asyncState.execute()
  }

  // "First load in flight" (spinner) vs "loaded and empty" (empty state).
  const hasLoadedOnce = ref(false)
  watch(asyncState.state, (val) => { if (val !== null) hasLoadedOnce.value = true })

  return {
    windowStart,
    windowEnd,
    rows: asyncState.state,
    isLoading: asyncState.isLoading,
    error: asyncState.error,
    hasLoadedOnce,
    fetchRows
  }
}
