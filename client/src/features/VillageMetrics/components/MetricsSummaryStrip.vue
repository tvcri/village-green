<script setup>
defineProps({
  // [{ label, accent: 'sr' | 'friends', stats: [{ label, value, note?, title? }] }]
  // One labeled group per program present, in display order. Values are
  // rendered as given, so the caller formats them (e.g. '41 h 30 m').
  groups: {
    type: Array,
    required: true,
  },
  // One group per row, tiles of equal width so the groups line up as columns
  // (Hub Metrics, whose Service Requests tiles carry percentages and do not
  // fit beside the other group).
  stacked: { type: Boolean, default: false },
})

defineOptions({ name: 'MetricsSummaryStrip' })
</script>

<template>
  <div class="summary-strip" :class="{ stacked }">
    <div
      v-for="group in groups"
      :key="group.label"
      class="stat-group"
      :class="`accent-${group.accent}`"
      role="group"
      :aria-label="group.label"
    >
      <div class="group-label">{{ group.label }}</div>
      <div v-for="stat in group.stats" :key="stat.label" class="stat">
        <div class="stat-label">{{ stat.label }}</div>
        <div class="stat-value">
          {{ stat.value }}
          <span v-if="stat.note" class="stat-note" :title="stat.title">{{ stat.note }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* One row of program groups on a wide screen. Each group needs ~560px for its
   label and four tiles, so two groups wrap to two lines below roughly 1200px. */
.summary-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 0.625rem;
  margin-bottom: 0.25rem;
}

.stat-group {
  display: flex;
  align-items: stretch;
  flex: 1 1 560px;
  min-width: 0;
  background: var(--color-background-light, #fff);
  border: 1px solid var(--color-border-default, #e5e7eb);
  border-radius: 6px;
}

.group-label {
  display: flex;
  align-items: center;
  max-width: 7.5rem;
  padding: 0.375rem 0.75rem;
  border-right: 1px solid var(--color-border-default, #e5e7eb);
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.2;
}
/* Program accents, light/dark pairs as SyncHolds: html.app-dark out-specifies
   the scoped light rule. Amber 700 in light theme because 500 is unreadable
   on white. */
.summary-strip {
  --accent-sr: var(--p-primary-color, #3b82f6);
  --accent-friends: var(--p-amber-700, #b45309);
}
:global(html.app-dark .summary-strip) {
  --accent-friends: var(--p-amber-400, #fbbf24);
}
.summary-strip.stacked .stat-group { flex-basis: 100%; }
.summary-strip.stacked .group-label { width: 7.5rem; }
/* Stacked groups line up as columns: equal tiles, not content-sized. A full
   row is wide enough that four equal tiles fit every label and note. */
.summary-strip.stacked .stat { flex: 1 1 0; }
.accent-sr .group-label { color: var(--accent-sr); }
.accent-friends .group-label { color: var(--accent-friends); }

/* Content-based basis: the main column is ~1150px wide even on a 1920 screen,
   so equal tiles truncated "Members contacted" while "Requests" had room to
   spare. Ellipsis below stays as the last resort. */
.stat {
  flex: 1 1 auto;
  min-width: 0;
  padding: 0.375rem 0.625rem;
  border-right: 1px solid var(--color-border-default, #e5e7eb);
}
.stat:last-child { border-right: 0; }

.stat-label {
  color: var(--color-text-muted, #6b7280);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stat-value {
  font-size: 1.25rem;
  font-weight: 600;
  white-space: nowrap;
}

/* A quiet gloss on the number (Hub Metrics' "85.6% of all"). */
.stat-note {
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--color-text-muted, #6b7280);
}

/* Phones: each group becomes a header row plus a 2×2 grid of tiles. In the row
   layout a tile's basis is its own content, so once the group is narrower than
   its content every tile shrinks and the widest value ("471 h 15 m") paints
   over the next tile. Measured on the 2026-12-07 prod dump, that starts at a
   ~508px viewport; a hypothetical "12,345 h 59 m" at ~545px. 640 clears both and
   matches the rest of VillageMetrics. A media query, not a container query: see
   the note at the bottom of MetricsChartCard.vue. Never ellipsize the value. */
@media (max-width: 640px) {
  .stat-group {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .group-label {
    grid-column: 1 / -1;
    max-width: none;
    border-right: 0;
    border-bottom: 1px solid var(--color-border-default, #e5e7eb);
  }

  /* Children: the label is 1, the tiles 2 onward. Even children sit in the left
     column; rows after the first get a top rule (robust to any tile count). */
  .stat { border-right: 0; }
  .stat:nth-child(even) { border-right: 1px solid var(--color-border-default, #e5e7eb); }
  .stat:nth-child(n + 4) { border-top: 1px solid var(--color-border-default, #e5e7eb); }
  /* An odd last tile spans the row rather than leaving an empty cell. Today
     both groups always have four. */
  .stat:last-child:nth-child(even) {
    grid-column: 1 / -1;
    border-right: 0;
  }
}
</style>
