// @vitest-environment jsdom
import { render, screen, waitFor, cleanup, fireEvent } from '@testing-library/vue'
import { describe, it, expect, vi, afterEach } from 'vitest'
import PrimeVue from 'primevue/config'
import NotificationHistoryDialog from '../components/NotificationHistoryDialog.vue'
import { getServiceRequest, updateServiceRequest } from '../api/serviceRequestApi.js'

const confirmRequire = vi.hoisted(() => vi.fn())
vi.mock('primevue/useconfirm', () => ({ useConfirm: () => ({ require: confirmRequire }) }))
vi.mock('../api/serviceRequestApi.js', () => ({
  getServiceRequest: vi.fn(),
  updateServiceRequest: vi.fn().mockResolvedValue({ serviceRequestId: '1', notificationHistory: [] }),
}))

const open = { id: 1, eventType: 'open', createdAt: '2026-12-08T15:00:00Z', sentAt: '2026-12-08T15:00:30Z', recipients: [{ id: 3, fullName: 'Lee, C' }] }
const lastChance = { id: 2, eventType: 'last_chance', createdAt: '2026-12-22T10:00:00Z', sentAt: '2026-12-22T10:00:30Z', recipients: [{ id: 3, fullName: 'Lee, C' }] }

afterEach(() => { cleanup(); vi.clearAllMocks() })

async function openAndResend (history) {
  getServiceRequest.mockResolvedValue({ serviceRequestId: '1', notificationHistory: history })
  const { rerender } = render(NotificationHistoryDialog, {
    props: { visible: false, serviceRequestId: '1', allowSendButton: true, status: 'Open' },
    global: { plugins: [PrimeVue], stubs: { teleport: true, transition: false } },
  })
  await rerender({ visible: true })
  await fireEvent.click(await screen.findByText('Resend Notification'))
}

describe('resending from the notification history', () => {
  it('sends straight away when no last chance has gone out', async () => {
    await openAndResend([open])
    await waitFor(() => expect(updateServiceRequest).toHaveBeenCalledWith('1', { notify: true }, ['notificationHistory']))
    expect(confirmRequire).not.toHaveBeenCalled()
  })

  it('asks first after a last chance, and sends once accepted', async () => {
    await openAndResend([open, lastChance])
    await waitFor(() => expect(confirmRequire).toHaveBeenCalledTimes(1))
    expect(confirmRequire.mock.calls[0][0].message)
      .toBe('A last-chance email went out on Tue, Dec 22. Email volunteers again anyway?')
    expect(updateServiceRequest).not.toHaveBeenCalled()
    confirmRequire.mock.calls[0][0].accept()
    await waitFor(() => expect(updateServiceRequest).toHaveBeenCalledTimes(1))
  })

  it.each(['reject', 'onHide'])('sends nothing on %s', async (callback) => {
    await openAndResend([open, lastChance])
    await waitFor(() => expect(confirmRequire).toHaveBeenCalledTimes(1))
    confirmRequire.mock.calls[0][0][callback]()
    await new Promise(r => setTimeout(r, 20))
    expect(updateServiceRequest).not.toHaveBeenCalled()
  })

  // One dialog serves every row, and a failed fetch leaves the previous
  // request's history behind: the warning would be about the wrong ride.
  it('offers no Resend when the history could not be loaded', async () => {
    getServiceRequest.mockRejectedValue(new Error('offline'))
    const { rerender } = render(NotificationHistoryDialog, {
      props: { visible: false, serviceRequestId: '1', allowSendButton: true, status: 'Open' },
      global: { plugins: [PrimeVue], stubs: { teleport: true, transition: false } },
    })
    await rerender({ visible: true })
    await screen.findByText(/load notification history/)
    expect(screen.queryByText(/(Re)?send Notification/i)).toBeNull()
  })

  it('labels the automatic emails', async () => {
    await openAndResend([open, lastChance])
    expect(screen.getByText('Last chance')).toBeTruthy()
  })
})
