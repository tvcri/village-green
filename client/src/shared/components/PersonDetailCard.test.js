// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/vue'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import '@testing-library/jest-dom/vitest'
import PrimeVue from 'primevue/config'
import PersonDetailCard from './PersonDetailCard.vue'
import { PAUSE_WORDING } from '../lib/volunteerPause.js'

vi.mock('../../components/PersonMap.vue', () => ({ default: { template: '<div />' } }))

beforeEach(() => {
  window.matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  // The card reads its map toggle from localStorage on setup; this jsdom has none.
  const store = new Map()
  vi.stubGlobal('localStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) })
})
afterEach(() => cleanup())

const base = { personId: '5', fullName: 'Currie, Robert, Jr.', lastName: 'Currie', firstName: 'Robert', suffix: 'Jr.' }

function mount (person, personType = 'member') {
  render(PersonDetailCard, { props: { person, personType }, global: { plugins: [PrimeVue] } })
}

describe('PersonDetailCard — 0027 fields', () => {
  it('Deceased tag follows the flag, not the date', () => {
    mount({ ...base, deceased: true, deceasedDate: '2026-08-01' })
    expect(screen.getByText('Deceased', { selector: '.title-tags .p-tag-label' })).toBeInTheDocument()
    expect(screen.getByText('2026-08-01')).toBeInTheDocument()
    cleanup()
    mount({ ...base, deceased: true, deceasedDate: null })
    expect(screen.getByText('Deceased', { selector: '.title-tags .p-tag-label' })).toBeInTheDocument()
    expect(screen.getByText('Date unknown')).toBeInTheDocument()
    cleanup()
    mount({ ...base, deceased: false, deceasedDate: null })
    expect(screen.queryByText('Deceased')).toBeNull()
    expect(screen.queryByText('Date unknown')).toBeNull()
  })

  it('a deceased person shows Deceased in place of the member and volunteer status tags', () => {
    mount({ ...base, deceased: true, deceasedDate: null, status: 'Active' }, 'member')
    const header = screen.getByText('Member Information').parentElement
    expect(header.querySelector('.p-tag-label').textContent).toBe('Deceased')
    expect(screen.queryByText('Active')).toBeNull()
    cleanup()
    mount({ ...base, deceased: true, deceasedDate: null, volunteerStatus: 'Active', capabilities: ['Driving'] }, 'volunteer')
    expect(screen.getByText('Volunteer Information').parentElement.querySelector('.p-tag-label').textContent).toBe('Deceased')
    expect(screen.queryByText('Active')).toBeNull()
  })

  it('shows the volunteer status as a tag in the Volunteer Information header', () => {
    mount({ ...base, volunteerStatus: 'Dropped', volunteerDropReasonName: 'Moved', volunteerStatusChangeNotes: 'Called to say so', capabilities: ['Driving'] }, 'volunteer')
    const header = screen.getByText('Volunteer Information').parentElement
    expect(header.querySelector('.p-tag-label').textContent).toBe('Dropped')
    expect(screen.queryByText('Active')).toBeNull()
    expect(screen.getByText('Drop Reason').nextElementSibling.textContent).toBe('Moved')
    expect(screen.getByText('Status Change Notes').nextElementSibling.textContent).toBe('Called to say so')
  })

  it('shows the member status as a tag in the Member Information header', () => {
    mount({ ...base, status: 'Dropped', dropReasonName: 'Moved' }, 'member')
    const header = screen.getByText('Member Information').parentElement
    expect(header.querySelector('.p-tag-label').textContent).toBe('Dropped')
    expect(screen.queryByText('Status')).toBeNull()
    expect(screen.getByText('Drop Reason').nextElementSibling.textContent).toBe('Moved')
  })

  it('a member who is also a volunteer shows each role its own status', () => {
    mount({ ...base, status: 'Active', volunteerStatus: 'Pending', capabilities: ['Driving'] }, 'member, volunteer')
    expect(screen.getByText('Member Information').parentElement.querySelector('.p-tag-label').textContent).toBe('Active')
    expect(screen.getByText('Volunteer Information').parentElement.querySelector('.p-tag-label').textContent).toBe('Pending')
  })

  it('lists languages with the preferred one marked', () => {
    mount({ ...base, languages: [
      { languageId: '1', name: 'English', tag: 'en', isPreferred: true },
      { languageId: '2', name: 'Spanish', tag: 'es', isPreferred: false },
    ] })
    expect(screen.getByText('English (preferred), Spanish')).toBeInTheDocument()
  })

  it('shows languages as a Personal Information subgroup', () => {
    mount({ ...base, languages: [
      { languageId: '1', name: 'English', tag: 'en', isPreferred: true },
    ] })
    const heading = screen.getByText('Languages')
    expect(heading.classList.contains('subsection-header')).toBe(true)
    expect(heading.closest('.section').querySelector('.section-header').textContent.trim()).toBe('Personal Information')
  })

  it('omits the Languages subgroup when the person has none', () => {
    mount({ ...base, languages: [] })
    expect(screen.queryByText('Languages')).toBeNull()
  })

  it('shows Demographics with an explicit No veteran answer', () => {
    mount({ ...base, gender: { genderId: '1', name: 'Female' }, races: [{ raceId: '1', name: 'Asian' }, { raceId: '5', name: 'White' }], isVeteran: false })
    expect(screen.getByText('Demographics')).toBeInTheDocument()
    expect(screen.getByText('Asian, White')).toBeInTheDocument()
    expect(screen.getByText('Veteran').nextElementSibling.textContent).toBe('No')
  })

  it('hides an unknown veteran answer and the whole section when nothing is present', () => {
    mount({ ...base, isVeteran: null, races: [] })
    expect(screen.queryByText('Demographics')).toBeNull()
  })

  it('shows circle service preferences in Member Information', () => {
    mount({ ...base, circlePreferences: [{ circleId: '1', name: 'Circle of Pride' }] })
    expect(screen.getByText('Circle of Pride')).toBeInTheDocument()
    expect(screen.getByText('Prefers a volunteer from')).toBeInTheDocument()
  })

  it('shows disabilities with their notes', () => {
    mount({ ...base, disabilities: [
      { disabilityId: '3', name: 'Hearing', note: 'Slight' },
      { disabilityId: '1', name: 'Vision', note: null },
    ] })
    expect(screen.getByText('Disabilities')).toBeInTheDocument()
    expect(screen.getByText('Hearing').closest('li').textContent).toContain('Slight')
    expect(screen.getByText('Vision')).toBeInTheDocument()
  })

  it('titles the card with the whole name, middle initial included', () => {
    mount({ ...base, middleInitial: 'A' })
    expect(document.querySelector('.title-name span').textContent).toBe('Currie, Robert A., Jr.')
    cleanup()
    mount({ ...base, firstName: null, suffix: null })
    expect(document.querySelector('.title-name span').textContent).toBe('Currie')
  })

  it('puts nickname and pronouns under the name, and nothing when neither is set', () => {
    mount({ ...base, nickname: 'Bob', pronouns: 'he/him' })
    expect(document.querySelector('.title-aside').textContent).toBe('\u201cBob\u201d \u00b7 he/him')
    cleanup()
    mount(base)
    expect(document.querySelector('.title-aside')).toBeNull()
  })

  it('shows circles as tags beside the village', () => {
    mount({ ...base, village: { villageId: '1', name: 'Providence' }, circles: [{ circleId: '2', name: 'OakHill' }] })
    const tags = [...document.querySelectorAll('.title-tags .p-tag')].map(t => t.textContent.trim())
    expect(tags).toEqual(['Providence', 'OakHill'])
  })
})

describe('PersonDetailCard — household links', () => {
  it('lists secondary members with their relationship on the primary', () => {
    mount({ ...base, secondaryPersons: [
      { personId: '6', fullName: 'Currie, Ann', secondaryType: 'Wife' },
      { personId: '7', fullName: 'Currie, Sam', secondaryType: null },
    ] })
    expect(screen.getByText('Secondary Members')).toBeInTheDocument()
    expect(screen.getByText('Currie, Ann (Wife); Currie, Sam')).toBeInTheDocument()
  })

  it('uses the singular label for one secondary and omits the field for none', () => {
    mount({ ...base, secondaryPersons: [{ personId: '6', fullName: 'Currie, Ann', secondaryType: 'Wife' }] })
    expect(screen.getByText('Secondary Member')).toBeInTheDocument()
    cleanup()
    mount({ ...base, secondaryPersons: [] })
    expect(screen.queryByText(/Secondary Member/)).toBeNull()
  })
})

describe('PersonDetailCard — volunteer trainings and positions', () => {
  const volunteerPerson = (extra) => ({
    personId: '1', firstName: 'Lorraine', lastName: 'Abbott', fullName: 'Abbott, Lorraine', volunteerStatus: 'Active',
    capabilities: [], associateVillages: [], vettings: [], ...extra,
  })

  it('shows position badges and one line per training, dates newest first', () => {
    mount(volunteerPerson({
      positions: [
        { volunteerPositionId: '1', positionId: '1', name: 'Steering Committee', scope: 'village', village: { villageId: '1', name: 'Barrington' }, circle: null },
        { volunteerPositionId: '2', positionId: '2', name: 'Board of Directors', scope: 'federation', village: null, circle: null },
      ],
      trainings: [
        { volunteerTrainingId: '1', trainingId: '1', name: 'Volunteer Training', completedDate: '2025-04-25', notes: 'email' },
        { volunteerTrainingId: '2', trainingId: '1', name: 'Volunteer Training', completedDate: '2023-05-02', notes: null },
        { volunteerTrainingId: '3', trainingId: '4', name: 'LSC Training', completedDate: null, notes: null },
      ],
    }), 'volunteer')
    expect(screen.getByText('Steering Committee · Barrington')).toBeInTheDocument()
    expect(screen.getByText('Board of Directors · Hub')).toBeInTheDocument()
    expect(screen.getByText('Apr 25, 2025; May 2, 2023')).toBeInTheDocument()
    expect(screen.getByText('date not recorded')).toBeInTheDocument()
    expect(screen.queryByText('email')).toBeNull()
  })

  it('shows Volunteer Information when positions are the only volunteer data', () => {
    mount(volunteerPerson({ volunteerStatus: null,
      positions: [{ volunteerPositionId: '2', positionId: '2', name: 'Board of Directors', scope: 'federation', village: null, circle: null }],
    }), 'volunteer')
    expect(screen.getByText('Volunteer Information')).toBeInTheDocument()
  })
})

describe('PersonDetailCard — pause beside the volunteer status tag', () => {
  const vol = { ...base, volunteerStatus: 'Active', capabilities: ['Driving'] }
  const actions = { 'volunteer-pause-actions': '<button data-testid="pause-open">Pause</button>' }
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-20T15:00:00Z')) })
  afterEach(() => vi.useRealTimers())

  function mountWithActions (person) {
    return render(PersonDetailCard, {
      props: { person, personType: 'volunteer' },
      slots: actions,
      global: { plugins: [PrimeVue] }
    })
  }
  const header = () => screen.getByText('Volunteer Information').parentElement

  it('shows no pause tag for an unpaused Active volunteer', () => {
    mountWithActions({ ...vol, pause: null })
    expect(screen.queryByTestId('pause-tag')).toBeNull()
  })

  it('shows the pause wording in the header, beside the status tag', () => {
    mountWithActions({ ...vol, pause: { startDate: '2026-12-01', endDate: '2026-12-15', scope: 'window' } })
    const tag = screen.getByTestId('pause-tag')
    expect(tag).toHaveTextContent(`${PAUSE_WORDING.tag} Dec 1–15`)
    expect(header()).toContainElement(tag)
    expect(header()).toHaveTextContent('Active')
  })

  it('shows no tag once the pause has expired', () => {
    mountWithActions({ ...vol, pause: { startDate: null, endDate: '2026-11-19', scope: 'all' } })
    expect(screen.queryByTestId('pause-tag')).toBeNull()
  })

  it('renders the pause actions in the header', () => {
    mountWithActions({ ...vol, pause: null })
    expect(header()).toContainElement(screen.getByTestId('pause-open'))
  })

  it('hides tag and actions for a Dropped volunteer and a deceased person', () => {
    const paused = { startDate: null, endDate: null, scope: 'all' }
    mountWithActions({ ...vol, volunteerStatus: 'Dropped', pause: paused })
    expect(screen.queryByTestId('pause-tag')).toBeNull()
    expect(screen.queryByTestId('pause-open')).toBeNull()
    cleanup()
    mountWithActions({ ...vol, deceased: true, pause: paused })
    expect(screen.queryByTestId('pause-tag')).toBeNull()
    expect(screen.queryByTestId('pause-open')).toBeNull()
  })
})

describe('PersonDetailCard — section header actions', () => {
  const both = { ...base, status: 'Active', volunteerStatus: 'Dropped', capabilities: ['Driving'] }
  const slots = {
    'personal-actions': '<button data-testid="personal-action">P</button>',
    'member-actions': '<button data-testid="member-action">M</button>',
    'volunteer-actions': '<button data-testid="volunteer-action">V</button>',
  }
  const header = text => screen.getByText(text).parentElement

  it('renders each slot in its own section header', () => {
    render(PersonDetailCard, { props: { person: both, personType: 'member, volunteer' }, slots, global: { plugins: [PrimeVue] } })
    expect(header('Personal Information')).toContainElement(screen.getByTestId('personal-action'))
    expect(header('Member Information')).toContainElement(screen.getByTestId('member-action'))
    expect(header('Volunteer Information')).toContainElement(screen.getByTestId('volunteer-action'))
  })

  it('renders no action wrapper when a host fills no slots', () => {
    const { container } = render(PersonDetailCard, { props: { person: both, personType: 'member, volunteer' }, global: { plugins: [PrimeVue] } })
    expect(container.querySelector('.section-header-actions')).toBeNull()
  })
})

describe('PersonDetailCard — LGL sync hint', () => {
  const RouterLinkStub = { props: ['to'], template: '<a :data-to="JSON.stringify(to)"><slot /></a>' }
  const mountDonor = (syncHoldCount) => render(PersonDetailCard, {
    props: { person: base, personType: 'member', donor: { lglConstituentId: '77', lastGiftDate: null }, syncHoldCount },
    global: { plugins: [PrimeVue], stubs: { RouterLink: RouterLinkStub } },
  })

  it('says how many items wait and links to the person’s holds', () => {
    mountDonor(2)
    expect(screen.getByText('2 items from the LGL sync to review.')).toBeInTheDocument()
    const link = screen.getByText('Review in LGL sync')
    expect(JSON.parse(link.getAttribute('data-to'))).toEqual({ name: 'meta-sync-holds', query: { personId: '5' } })
  })

  it('uses the singular for one', () => {
    mountDonor(1)
    expect(screen.getByText('1 item from the LGL sync to review.')).toBeInTheDocument()
  })

  it('shows nothing when there are none', () => {
    mountDonor(0)
    expect(screen.queryByText('Review in LGL sync')).toBeNull()
  })
})

describe('PersonDetailCard — birth month', () => {
  it('without the full date: Birth Month', () => {
    mount({ ...base, deceased: false, birthMonth: 3 })
    expect(screen.getByTestId('birth-month')).toHaveTextContent('Birth MonthMarch')
    expect(screen.queryByText('Birth Date')).toBeNull()
  })

  it('with the full date: Birth Date replaces the month', () => {
    mount({ ...base, deceased: false, birthDate: '1956-03-15', birthMonth: 3 })
    expect(screen.getByText('1956-03-15')).toBeInTheDocument()
    expect(screen.queryByTestId('birth-month')).toBeNull()
  })

  it('no age is ever shown', () => {
    mount({ ...base, deceased: true, deceasedDate: '2020-01-10', birthMonth: 3, age: 63 })
    expect(screen.queryByText(/^Age/)).toBeNull()
    expect(screen.getByTestId('birth-month')).toHaveTextContent('March')
  })

  it('no Dates group when none of the fields arrive', () => {
    mount({ ...base, deceased: false, birthMonth: null })
    expect(screen.queryByText('Dates')).toBeNull()
  })
})

describe('PersonDetailCard — history slot', () => {
  it('sits inside the card, above the map', () => {
    const { container } = render(PersonDetailCard, {
      props: { person: { ...base, address: '1 Main St', city: 'Warwick', state: 'RI' }, personType: 'member' },
      slots: { history: '<p data-testid="slotted">history</p>' },
      global: { plugins: [PrimeVue] }
    })
    const slotted = screen.getByTestId('slotted')
    const map = container.querySelector('.map-section')
    expect(container.querySelector('.detail-card').contains(slotted)).toBe(true)
    expect(slotted.compareDocumentPosition(map) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
