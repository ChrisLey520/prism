<script setup lang="ts">
import { computed, h, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  NButton,
  NCard,
  NDataTable,
  NFormItem,
  NGi,
  NGrid,
  NInput,
  NPageHeader,
  NSelect,
  NSpace,
  NSpin,
  NTag,
  NText,
  NTooltip,
  useMessage,
} from 'naive-ui';
import type { DataTableColumns, SelectOption } from 'naive-ui';
import { fetchEventList, fetchHourlyMetrics } from '../api';
import AppShell from '../components/AppShell.vue';
import { useI18n } from 'vue-i18n';

const router = useRouter();
const message = useMessage();
const { t } = useI18n();

const loading = ref(false);
const chartLoading = ref(false);
const items = ref<
  Array<{
    id: string;
    eventId: string;
    receivedAt: string;
    type: string;
    platform: string;
    release: string | null;
    route: string | null;
    message: string | null;
    projectKey: string;
  }>
>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);

const filters = ref<{
  projectKey: string;
  platform: string;
  release: string;
  route: string;
  type: string | null;
}>({
  projectKey: '',
  platform: '',
  release: '',
  route: '',
  type: 'error',
});

const FILTERS_STORAGE_KEY = 'prism.events.filters.v1';
const TABLE_STORAGE_KEY = 'prism.events.table.v1';

function restoreFilters(): void {
  try {
    const raw = localStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw) as Partial<typeof filters.value>;
    filters.value = {
      ...filters.value,
      ...(typeof obj.projectKey === 'string' ? { projectKey: obj.projectKey } : {}),
      ...(typeof obj.platform === 'string' ? { platform: obj.platform } : {}),
      ...(typeof obj.release === 'string' ? { release: obj.release } : {}),
      ...(typeof obj.route === 'string' ? { route: obj.route } : {}),
      ...(typeof obj.type === 'string' || obj.type === null ? { type: obj.type } : {}),
    };
  } catch {
    // ignore
  }
}

watch(
  filters,
  (v) => {
    try {
      localStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(v));
    } catch {
      // ignore
    }
  },
  { deep: true },
);

type Density = 'compact' | 'normal';
const density = ref<Density>('compact');
const visibleKeys = ref<Array<string>>(['receivedAt', 'type', 'platform', 'projectKey', 'release', 'route', 'message']);

function restoreTablePrefs(): void {
  try {
    const raw = localStorage.getItem(TABLE_STORAGE_KEY);
    if (!raw) return;
    const obj = JSON.parse(raw) as { density?: Density; visibleKeys?: string[] };
    if (obj.density === 'compact' || obj.density === 'normal') density.value = obj.density;
    if (Array.isArray(obj.visibleKeys) && obj.visibleKeys.every((k) => typeof k === 'string')) visibleKeys.value = obj.visibleKeys;
  } catch {
    // ignore
  }
}

watch(
  [density, visibleKeys],
  () => {
    try {
      localStorage.setItem(TABLE_STORAGE_KEY, JSON.stringify({ density: density.value, visibleKeys: visibleKeys.value }));
    } catch {
      // ignore
    }
  },
  { deep: true },
);

const eventTypeOptions: SelectOption[] = [
  { label: 'error', value: 'error' },
  { label: 'resource_error', value: 'resource_error' },
  { label: 'http_error', value: 'http_error' },
  { label: 'http_slow', value: 'http_slow' },
  { label: 'web_vital', value: 'web_vital' },
  { label: 'timing', value: 'timing' },
  { label: 'healthcheck', value: 'healthcheck' },
  { label: 'custom', value: 'custom' },
];

/** 按日聚合（由小时桶汇总） */
const dailyBars = ref<Array<{ day: string; count: number }>>([]);

function typeTagType(t: string): 'default' | 'error' | 'info' | 'success' | 'warning' | 'primary' {
  if (t === 'error' || t === 'resource_error' || t === 'http_error') return 'error';
  if (t === 'http_slow' || t === 'timing') return 'warning';
  if (t === 'web_vital' || t === 'healthcheck') return 'info';
  return 'default';
}

const allColumns = computed<DataTableColumns<(typeof items.value)[number]>>(() => [
  { title: t('page.events.table.receivedAt'), key: 'receivedAt', width: 200, ellipsis: { tooltip: true } },
  {
    title: t('page.events.table.type'),
    key: 'type',
    width: 150,
    render(row) {
      return h(NTag, { size: 'small', type: typeTagType(row.type), bordered: false }, { default: () => row.type });
    },
  },
  { title: t('page.events.table.platform'), key: 'platform', width: 140 },
  { title: t('page.events.table.project'), key: 'projectKey', width: 120 },
  { title: t('page.events.table.release'), key: 'release', ellipsis: { tooltip: true } },
  { title: t('page.events.table.route'), key: 'route', ellipsis: { tooltip: true } },
  { title: t('page.events.table.message'), key: 'message', ellipsis: { tooltip: true } },
]);

const columnOptions = computed<SelectOption[]>(() => [
  { label: t('page.events.table.receivedAt'), value: 'receivedAt' },
  { label: t('page.events.table.type'), value: 'type' },
  { label: t('page.events.table.platform'), value: 'platform' },
  { label: t('page.events.table.project'), value: 'projectKey' },
  { label: t('page.events.table.release'), value: 'release' },
  { label: t('page.events.table.route'), value: 'route' },
  { label: t('page.events.table.message'), value: 'message' },
]);

const columns = computed<DataTableColumns<(typeof items.value)[number]>>(() => {
  const allow = new Set(visibleKeys.value);
  return allColumns.value.filter((c) => {
    const k = (c as unknown as { key?: unknown }).key;
    return typeof k === 'string' && allow.has(k);
  });
});

const maxDayCount = computed(() => Math.max(1, ...dailyBars.value.map((d) => d.count)));

async function loadChart(): Promise<void> {
  const pk = filters.value.projectKey.trim();
  if (!pk) {
    dailyBars.value = [];
    return;
  }
  chartLoading.value = true;
  try {
    const { buckets } = await fetchHourlyMetrics({
      projectKey: pk,
      days: 14,
      ...(filters.value.type ? { type: filters.value.type } : {}),
      ...(filters.value.release ? { release: filters.value.release } : {}),
    });
    const byDay = new Map<string, number>();
    for (const b of buckets) {
      const day = b.bucketStart.slice(0, 10);
      byDay.set(day, (byDay.get(day) ?? 0) + b.count);
    }
    dailyBars.value = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, count]) => ({ day, count }));
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
    dailyBars.value = [];
  } finally {
    chartLoading.value = false;
  }
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    const q = new URLSearchParams();
    q.set('page', String(page.value));
    q.set('pageSize', String(pageSize.value));
    if (filters.value.projectKey) q.set('projectKey', filters.value.projectKey);
    if (filters.value.platform) q.set('platform', filters.value.platform);
    if (filters.value.release) q.set('release', filters.value.release);
    if (filters.value.route) q.set('route', filters.value.route);
    if (filters.value.type) q.set('type', filters.value.type);
    const res = await fetchEventList(q);
    items.value = res.items;
    total.value = res.total;
    await loadChart();
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  restoreFilters();
  restoreTablePrefs();
  void load();
});

watch([page, pageSize], () => void load());

function rowProps(row: (typeof items.value)[number]) {
  return {
    style: 'cursor:pointer',
    onClick: () => router.push(`/events/${row.id}`),
  };
}
</script>

<template>
  <AppShell>
    <div class="prism-page">
      <n-page-header :title="t('page.events.title')" :subtitle="t('page.events.subtitle')">
        <template #extra>
          <n-space :size="10">
            <n-button secondary @click="() => { page = 1; void load(); }">{{ t('page.events.refresh') }}</n-button>
          </n-space>
        </template>
      </n-page-header>

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.events.filtersTitle') }}</n-text>
            <n-text depth="3" style="font-size: 12px">{{ t('page.events.filtersHint') }}</n-text>
          </div>
        </template>

        <!-- Naive UI 的响应式断点：xs/s/m/l/xl/2xl -->
        <n-grid :x-gap="12" :y-gap="12" cols="1 s:2 m:3 l:6" responsive="screen">
          <n-gi>
            <n-form-item :label="t('page.events.filter.projectKey')" label-placement="top">
              <n-input v-model:value="filters.projectKey" size="medium" clearable :placeholder="t('page.events.filter.pkPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.events.filter.platform')" label-placement="top">
              <n-input v-model:value="filters.platform" size="medium" clearable :placeholder="t('page.events.filter.platformPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.events.filter.release')" label-placement="top">
              <n-input v-model:value="filters.release" size="medium" clearable :placeholder="t('page.events.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.events.filter.route')" label-placement="top">
              <n-input v-model:value="filters.route" size="medium" clearable :placeholder="t('page.events.filter.routePlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.events.filter.type')" label-placement="top">
              <n-select v-model:value="filters.type" size="medium" :options="eventTypeOptions" filterable clearable />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item label=" " label-placement="top">
              <n-button type="primary" size="medium" block @click="() => { page = 1; void load(); }">{{ t('page.events.filter.query') }}</n-button>
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.events.table.columns')" label-placement="top">
              <n-select v-model:value="visibleKeys" multiple size="medium" :options="columnOptions" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.events.table.density')" label-placement="top">
              <n-select
                v-model:value="density"
                size="medium"
                :options="[
                  { label: t('page.events.table.densityCompact'), value: 'compact' },
                  { label: t('page.events.table.densityNormal'), value: 'normal' },
                ]"
              />
            </n-form-item>
          </n-gi>
        </n-grid>

        <n-text v-if="!filters.projectKey.trim()" depth="3" style="display: block; margin-top: 6px; font-size: 12px; line-height: 1.5">
          {{ t('page.events.needProjectKeyForTrend') }}
        </n-text>
      </n-card>

      <n-card v-if="filters.projectKey.trim()" style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.events.trendTitle') }}</n-text>
            <n-text depth="3" style="font-size: 12px">{{ t('page.events.trendMeta') }}</n-text>
          </div>
        </template>

        <n-spin :show="chartLoading">
          <div v-if="dailyBars.length === 0" style="color: var(--n-text-color-3); padding: 6px 2px">
            {{ t('page.events.trendEmpty') }}
          </div>
          <div
            v-else
            style="
              display: flex;
              align-items: flex-end;
              gap: 8px;
              height: 170px;
              padding: 10px 8px 6px;
              border-radius: 12px;
              border: 1px solid rgba(255, 255, 255, 0.08);
              background: rgba(255, 255, 255, 0.03);
            "
          >
            <div
              v-for="bar in dailyBars"
              :key="bar.day"
              style="flex: 1; min-width: 10px; display: flex; flex-direction: column; justify-content: flex-end; align-items: center"
            >
              <n-tooltip trigger="hover">
                <template #trigger>
                  <div
                    :style="{
                      width: '100%',
                      maxWidth: '22px',
                      height: `${(bar.count / maxDayCount) * 120}px`,
                      minHeight: bar.count > 0 ? '6px' : '0',
                      background:
                        'linear-gradient(180deg, rgba(129,140,248,0.95) 0%, rgba(56,189,248,0.55) 55%, rgba(244,114,182,0.35) 100%)',
                      borderRadius: '10px 10px 6px 6px',
                      boxShadow: '0 10px 30px rgba(0,0,0,0.25)',
                    }"
                  />
                </template>
                {{ bar.day }} · {{ bar.count }}
              </n-tooltip>
              <n-text depth="3" style="font-size: 11px; margin-top: 8px">{{ bar.day.slice(5) }}</n-text>
            </div>
          </div>
        </n-spin>
      </n-card>

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.events.listTitle') }}</n-text>
            <n-text depth="3" style="font-size: 12px">{{ t('page.events.total', { total }) }}</n-text>
          </div>
        </template>

        <n-data-table
          :columns="columns"
          :data="items"
          :loading="loading"
          :bordered="false"
          :single-line="false"
          striped
          :size="density === 'compact' ? 'small' : 'medium'"
          :row-props="rowProps"
          :pagination="{
            page: page,
            pageSize: pageSize,
            itemCount: total,
            showSizePicker: true,
            pageSizes: [10, 20, 50],
            onUpdatePage: (p) => { page = p; },
            onUpdatePageSize: (s) => { pageSize = s; page = 1; },
          }"
        />
      </n-card>
    </div>
  </AppShell>
</template>
