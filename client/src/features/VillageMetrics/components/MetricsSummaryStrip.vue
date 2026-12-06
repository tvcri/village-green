<script setup>
defineProps({
  // [{ label, accent: 'sr' | 'friends', stats: [{ label, value }] }]
  // One labeled group per program present, in display order. Values are
  // rendered as given, so the caller formats them (e.g. '41 h 30 m').
  groups: {
    type: Array,
    required: true,
  },
})

defineOptions({ name: 'MetricsSummaryStrip' })
</script>

<template>
  <div class="summary-strip">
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
        <div class="stat-value">{{ stat.value }}</div>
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
</style>
