// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { nextTick } from 'vue'
import { useFriendWindow } from './useFriendWindow.js'

const flush = async () => { await nextTick(); await new Promise(r => setTimeout(r, 0)); await nextTick() }

describe('useFriendWindow', () => {
  it('defaults the window to the last 30 days, unbounded above', () => {
    const { windowStart, windowEnd } = useFriendWindow({ fetcher: vi.fn().mockResolvedValue([]), today: '2026-07-26' })
    expect(windowStart.value).toBe('2026-06-26')
    expect(windowEnd.value).toBe('')
  })

  it('fetches the window with no end bound', async () => {
    const fetcher = vi.fn().mockResolvedValue([])
    const w = useFriendWindow({ fetcher, today: '2026-07-26' })
    await w.fetchRows()
    expect(fetcher).toHaveBeenCalledWith({ dateStart: '2026-06-26', dateEnd: undefined })
  })

  it('passes an upper bound when windowEnd is set', async () => {
    const fetcher = vi.fn().mockResolvedValue([])
    const w = useFriendWindow({ fetcher, today: '2026-07-26' })
    w.windowEnd.value = '2026-07-01'
    await w.fetchRows()
    expect(fetcher.mock.calls[0][0].dateEnd).toBe('2026-07-01')
  })

  it('shifts across a month boundary on the civil calendar', () => {
    const { windowStart } = useFriendWindow({ fetcher: vi.fn().mockResolvedValue([]), today: '2026-03-01' })
    expect(windowStart.value).toBe('2026-01-30')
  })

  it('makes no request while canFetch is false, keeping the last rows', async () => {
    const fetcher = vi.fn().mockResolvedValue([{ friendId: 'a' }])
    let allowed = true
    const w = useFriendWindow({ fetcher, canFetch: () => allowed, today: '2026-07-26' })
    await w.fetchRows()
    await flush()
    allowed = false
    await w.fetchRows()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(w.rows.value.map(r => r.friendId)).toEqual(['a'])
  })

  it('a cleared From drops the rows instead of fetching', async () => {
    const fetcher = vi.fn().mockResolvedValue([{ friendId: 'a' }])
    const w = useFriendWindow({ fetcher, today: '2026-07-26' })
    await w.fetchRows()
    await flush()
    w.windowStart.value = ''
    await w.fetchRows()
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(w.rows.value).toBeNull()
  })

  it('marks hasLoadedOnce after the first load', async () => {
    const w = useFriendWindow({ fetcher: vi.fn().mockResolvedValue([]), today: '2026-07-26' })
    expect(w.hasLoadedOnce.value).toBe(false)
    await w.fetchRows()
    await flush()
    expect(w.hasLoadedOnce.value).toBe(true)
  })
})
