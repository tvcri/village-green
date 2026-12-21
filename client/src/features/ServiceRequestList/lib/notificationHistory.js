// Pure logic for the notification-history UI. All branching that can be wrong
// (status derivation, timestamp selection, recipient formatting, sort order)
// lives here so it can be unit-tested without a component test harness.

export const eventStatus = (entry) => {
  if (entry?.sentAt) return 'sent'
  if (entry?.failedAt) return 'failed'
  return 'pending'
}

export const eventStatusSeverity = (status) => {
  switch (status) {
    case 'sent': return 'success'
    case 'failed': return 'danger'
    default: return 'secondary'
  }
}

export const formatEventDate = (dateStr) => {
  if (!dateStr) return ''
  const date = new Date(dateStr)
  return date.toLocaleString('en-US', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  })
}

export const outcomeLabel = (entry) => {
  const status = eventStatus(entry)
  if (status === 'sent') return `Sent ${formatEventDate(entry.sentAt)}`
  if (status === 'failed') return `Failed ${formatEventDate(entry.failedAt)}`
  return `Created ${formatEventDate(entry?.createdAt)}`
}

// The automatic repeats for an unfilled ride. Never call these "reminders":
// that is the two-days-out email to the assigned volunteer.
const NUDGE_LABELS = {
  two_week_nudge: '14-day nudge',
  one_week_nudge: 'One-week nudge',
  last_chance: 'Last chance',
}

export const eventTypeLabel = (eventType) => {
  if (!eventType) return ''
  if (NUDGE_LABELS[eventType]) return NUDGE_LABELS[eventType]
  return eventType.charAt(0).toUpperCase() + eventType.slice(1)
}

// Recipient fullNames as an array (for rendering one chip per name). Names are
// themselves "Last, First", so comma-joining reads ambiguously — the UI renders
// these as individual chips instead. Sorted alphabetically because the API
// returns recipients in non-deterministic personId order. Empty array when
// there are no recipients.
export const recipientList = (entry) =>
  (entry?.recipients ?? [])
    .map(r => r.fullName)
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b))

// The question to ask before volunteers are emailed by hand again, or null if no
// last-chance email has reached anybody. A row sent to no one (the ride was
// filled first, or every volunteer was paused) doesn't count.
export const lastChanceWarning = (history) => {
  const sentAt = (history ?? [])
    .filter(e => e.eventType === 'last_chance' && e.sentAt && e.recipients?.length)
    .map(e => e.sentAt)
    .sort()
    .at(-1)
  if (!sentAt) return null
  const day = new Date(sentAt).toLocaleDateString('en-US', {
    timeZone: 'America/New_York', weekday: 'short', month: 'short', day: 'numeric',
  })
  return `A last-chance email went out on ${day}. Email volunteers again anyway?`
}

// Resolves true when there is nothing to warn about or the user goes ahead.
// `confirm` is PrimeVue's useConfirm() service. onHide covers Escape and the X,
// which don't call reject.
export const confirmAfterLastChance = (confirm, history) => {
  const message = lastChanceWarning(history)
  if (!message) return Promise.resolve(true)
  return new Promise((resolve) => {
    confirm.require({
      header: 'Email volunteers again?',
      message,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Email again',
      rejectLabel: 'Go back',
      rejectProps: { severity: 'secondary' },
      accept: () => resolve(true),
      reject: () => resolve(false),
      onHide: () => resolve(false),
    })
  })
}

export const sortHistory = (history) =>
  (Array.isArray(history) ? [...history] : [])
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
