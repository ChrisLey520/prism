<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import {
  NButton,
  NCard,
  NDataTable,
  NFormItem,
  NGi,
  NGrid,
  NInput,
  NInputNumber,
  NPageHeader,
  NSelect,
  NSpace,
  NSpin,
  NTag,
  NText,
  useMessage,
} from 'naive-ui';
import type { DataTableColumns, SelectOption } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import AppShell from '../components/AppShell.vue';
import { fetchWebVitals } from '../api';

const message = useMessage();
const { t } = useI18n();

type VitalName = 'CLS' | 'LCP' | 'INP' | 'FCP' | 'TTFB';

const loading = ref(false);
const filters = ref<{ projectKey: string; release: string; days: number }>({
  projectKey: '',
  release: '',
  days: 14,
});
const route = ref('');

const raw = ref<
  Array<{
    day: string;
    name: VitalName;
    count: number;
    avg: number;
    p75: number;
  }>
>([]);

const metricOptions: SelectOption[] = [
  { label: 'CLS', value: 'CLS' },
  { label: 'LCP', value: 'LCP' },
  { label: 'INP', value: 'INP' },
  { label: 'FCP', value: 'FCP' },
  { label: 'TTFB', value: 'TTFB' },
];

const selectedMetric = ref<VitalName>('LCP');

function unit(name: VitalName): string {
  return name === 'CLS' ? '' : 'ms';
}

function fmt(name: VitalName, v: number): string {
  if (!Number.isFinite(v)) return '-';
  if (name === 'CLS') return String(Math.round(v * 1000) / 1000);
  return String(Math.round(v * 100) / 100);
}

function tagType(name: VitalName): 'default' | 'info' | 'warning' | 'error' {
  if (name === 'CLS') return 'info';
  if (name === 'LCP') return 'warning';
  if (name === 'INP') return 'warning';
  return 'info';
}

const rowsForMetric = computed(() => raw.value.filter((r) => r.name === selectedMetric.value));

const columns = computed<DataTableColumns<(typeof rowsForMetric.value)[number]>>(() => [
  { title: t('page.vitals.table.day'), key: 'day', width: 120 },
  {
    title: t('page.vitals.table.metric'),
    key: 'name',
    width: 110,
    render(row) {
      return h(NTag, { size: 'small', bordered: false, type: tagType(row.name) }, { default: () => row.name });
    },
  },
  {
    title: t('page.vitals.table.p75'),
    key: 'p75',
    width: 140,
    render(row) {
      return `${fmt(row.name, row.p75)}${unit(row.name) ? ' ' + unit(row.name) : ''}`;
    },
  },
  {
    title: t('page.vitals.table.avg'),
    key: 'avg',
    width: 140,
    render(row) {
      return `${fmt(row.name, row.avg)}${unit(row.name) ? ' ' + unit(row.name) : ''}`;
    },
  },
  { title: t('page.vitals.table.count'), key: 'count', width: 100 },
]);

async function load(): Promise<void> {
  const pk = filters.value.projectKey.trim();
  if (!pk) {
    raw.value = [];
    return;
  }
  loading.value = true;
  try {
    const out = await fetchWebVitals({
      projectKey: pk,
      days: filters.value.days,
      ...(filters.value.release ? { release: filters.value.release } : {}),
      ...(route.value.trim() ? { route: route.value.trim() } : {}),
    });
    raw.value = out.series;
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
    raw.value = [];
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());
</script>

<template>
  <AppShell>
    <div class="prism-page" style="max-width: 1180px">
      <n-page-header :title="t('page.vitals.title')" :subtitle="t('page.vitals.subtitle')" />

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.vitals.filtersTitle') }}</n-text>
            <n-space :size="10">
              <n-button secondary @click="() => void load()">{{ t('page.vitals.refresh') }}</n-button>
            </n-space>
          </div>
        </template>

        <n-grid :x-gap="12" :y-gap="12" cols="1 s:2 m:3 l:6" responsive="screen">
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.vitals.filter.projectKey')" label-placement="top">
              <n-input v-model:value="filters.projectKey" size="medium" clearable :placeholder="t('page.vitals.filter.pkPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.vitals.filter.release')" label-placement="top">
              <n-input v-model:value="filters.release" size="medium" clearable :placeholder="t('page.vitals.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.vitals.filter.route')" label-placement="top">
              <n-input v-model:value="route" size="medium" clearable :placeholder="t('page.vitals.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.vitals.filter.days')" label-placement="top">
              <n-input-number v-model:value="filters.days" :min="1" :max="90" style="width: 100%" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.vitals.filter.metric')" label-placement="top">
              <n-select v-model:value="selectedMetric" size="medium" :options="metricOptions" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item label=" " label-placement="top">
              <n-button type="primary" size="medium" block @click="() => void load()">{{ t('page.vitals.filter.query') }}</n-button>
            </n-form-item>
          </n-gi>
        </n-grid>
      </n-card>

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.vitals.listTitle') }}</n-text>
            <n-text depth="3" style="font-size: 12px">{{ t('page.vitals.listHint') }}</n-text>
          </div>
        </template>

        <n-spin :show="loading">
          <div v-if="!filters.projectKey.trim()" style="color: var(--n-text-color-3); padding: 6px 2px">
            {{ t('page.vitals.needProjectKey') }}
          </div>
          <div v-else-if="rowsForMetric.length === 0" style="color: var(--n-text-color-3); padding: 6px 2px">
            {{ t('page.vitals.empty') }}
          </div>
          <n-data-table v-else :columns="columns" :data="rowsForMetric" :bordered="false" striped size="small" />
        </n-spin>
      </n-card>
    </div>
  </AppShell>
</template>

