<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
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
  NProgress,
  NSpace,
  NTag,
  NText,
  useMessage,
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import AppShell from '../components/AppShell.vue';
import PrismPanelState from '../components/PrismPanelState.vue';
import { fetchReleaseDaily } from '../api';

const { t } = useI18n();
const message = useMessage();

const loading = ref(false);
const error = ref<string | null>(null);
const filters = ref<{ projectKey: string; release: string; env: string; days: number }>({
  projectKey: '',
  release: '',
  env: '',
  days: 14,
});

type Row = {
  day: string;
  release: string;
  env: string;
  totalSessions: number;
  errorSessions: number;
  errorSessionRate: number;
};

const rows = ref<Row[]>([]);

function pct(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(100, Math.round(v * 10000) / 100));
}

function rateTagType(v: number): 'default' | 'success' | 'warning' | 'error' {
  if (!Number.isFinite(v)) return 'default';
  if (v <= 0.01) return 'success';
  if (v <= 0.05) return 'warning';
  return 'error';
}

const columns = computed<DataTableColumns<Row>>(() => [
  { title: t('page.releaseHealth.table.day'), key: 'day', width: 120 },
  {
    title: t('page.releaseHealth.table.release'),
    key: 'release',
    width: 160,
    ellipsis: { tooltip: true },
    render(row) {
      return row.release || '-';
    },
  },
  { title: t('page.releaseHealth.table.env'), key: 'env', width: 120, render: (r) => r.env || '-' },
  { title: t('page.releaseHealth.table.totalSessions'), key: 'totalSessions', width: 140 },
  { title: t('page.releaseHealth.table.errorSessions'), key: 'errorSessions', width: 140 },
  {
    title: t('page.releaseHealth.table.errorSessionRate'),
    key: 'errorSessionRate',
    width: 220,
    render(row) {
      return h('div', { style: 'display:flex;align-items:center;gap:10px' }, [
        h(NProgress, { type: 'line', percentage: pct(row.errorSessionRate), showIndicator: false, height: 8, style: 'flex:1' }),
        h(
          NTag,
          { size: 'small', bordered: false, type: rateTagType(row.errorSessionRate) },
          { default: () => `${pct(row.errorSessionRate)}%` },
        ),
      ]);
    },
  },
]);

async function load(): Promise<void> {
  const pk = filters.value.projectKey.trim();
  if (!pk) {
    rows.value = [];
    return;
  }
  loading.value = true;
  error.value = null;
  try {
    const out = await fetchReleaseDaily({
      projectKey: pk,
      days: filters.value.days,
      ...(filters.value.release ? { release: filters.value.release } : {}),
      ...(filters.value.env ? { env: filters.value.env } : {}),
    });
    rows.value = out.series;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    error.value = msg;
    message.error(msg);
    rows.value = [];
  } finally {
    loading.value = false;
  }
}

function onQuery(): void {
  void load();
}

onMounted(() => void load());
</script>

<template>
  <AppShell>
    <div class="prism-page" style="max-width: 1180px">
      <n-page-header :title="t('page.releaseHealth.title')" :subtitle="t('page.releaseHealth.subtitle')" />

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.releaseHealth.filtersTitle') }}</n-text>
            <n-space :size="10">
              <n-button secondary @click="() => void load()">{{ t('page.releaseHealth.refresh') }}</n-button>
            </n-space>
          </div>
        </template>

        <n-grid :x-gap="12" :y-gap="12" cols="1 s:2 m:3 l:6" responsive="screen">
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.releaseHealth.filter.projectKey')" label-placement="top">
              <n-input v-model:value="filters.projectKey" size="medium" clearable :placeholder="t('page.releaseHealth.filter.pkPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.releaseHealth.filter.release')" label-placement="top">
              <n-input v-model:value="filters.release" size="medium" clearable :placeholder="t('page.releaseHealth.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.releaseHealth.filter.env')" label-placement="top">
              <n-input v-model:value="filters.env" size="medium" clearable :placeholder="t('page.releaseHealth.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.releaseHealth.filter.days')" label-placement="top">
              <n-input-number v-model:value="filters.days" :min="1" :max="90" style="width: 100%" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item label=" " label-placement="top">
              <n-button type="primary" size="medium" block @click="onQuery">{{ t('page.releaseHealth.filter.query') }}</n-button>
            </n-form-item>
          </n-gi>
        </n-grid>
      </n-card>

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.releaseHealth.listTitle') }}</n-text>
            <n-text depth="3" style="font-size: 12px">{{ t('page.releaseHealth.listHint') }}</n-text>
          </div>
        </template>

        <PrismPanelState
          :loading="loading"
          :error="error"
          :empty="!loading && !error && rows.length === 0"
          :empty-text="filters.projectKey.trim() ? t('page.releaseHealth.empty') : t('page.releaseHealth.needProjectKey')"
        >
          <n-data-table :columns="columns" :data="rows" :bordered="false" striped size="small" />
        </PrismPanelState>
      </n-card>
    </div>
  </AppShell>
</template>

