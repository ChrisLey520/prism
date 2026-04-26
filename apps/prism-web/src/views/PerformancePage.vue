<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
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
  NSpace,
  NTag,
  NText,
  useMessage,
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import AppShell from '../components/AppShell.vue';
import PrismPanelState from '../components/PrismPanelState.vue';
import { fetchPerformanceSummary } from '../api';

const { t } = useI18n();
const message = useMessage();

const loading = ref(false);
const error = ref<string | null>(null);
const filters = ref<{ projectKey: string; release: string; route: string; days: number }>({
  projectKey: '',
  release: '',
  route: '',
  days: 7,
});

const data = ref<null | Awaited<ReturnType<typeof fetchPerformanceSummary>>>(null);

async function load(): Promise<void> {
  const pk = filters.value.projectKey.trim();
  if (!pk) {
    data.value = null;
    return;
  }
  loading.value = true;
  error.value = null;
  try {
    data.value = await fetchPerformanceSummary({
      projectKey: pk,
      days: filters.value.days,
      ...(filters.value.release ? { release: filters.value.release } : {}),
      ...(filters.value.route ? { route: filters.value.route } : {}),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    error.value = msg;
    message.error(msg);
    data.value = null;
  } finally {
    loading.value = false;
  }
}

function onQuery(): void {
  void load();
}

const topRoutes = computed(() => data.value?.topRoutes ?? []);
const topIssues = computed(() => data.value?.topIssues ?? []);
const topResources = computed(() => data.value?.topResources ?? []);

const routeCols = computed<DataTableColumns<(typeof topRoutes.value)[number]>>(() => [
  { title: t('page.performance.table.route'), key: 'route', ellipsis: { tooltip: true } },
  { title: 'p75 LCP', key: 'p75Lcp', width: 120, render: (r) => (r.p75Lcp == null ? '-' : String(Math.round(r.p75Lcp * 100) / 100)) },
  { title: 'p75 INP', key: 'p75Inp', width: 120, render: (r) => (r.p75Inp == null ? '-' : String(Math.round(r.p75Inp * 100) / 100)) },
  { title: 'p75 FCP', key: 'p75Fcp', width: 120, render: (r) => (r.p75Fcp == null ? '-' : String(Math.round(r.p75Fcp * 100) / 100)) },
]);

const issueCols = computed<DataTableColumns<(typeof topIssues.value)[number]>>(() => [
  { title: t('page.performance.table.issueTitle'), key: 'title', ellipsis: { tooltip: true } },
  { title: t('page.performance.table.issueCount'), key: 'totalCount', width: 120 },
  {
    title: t('page.performance.table.issueFp'),
    key: 'fingerprint',
    width: 140,
    render: (r) => r.fingerprint.slice(0, 10),
  },
]);

const resourceCols = computed<DataTableColumns<(typeof topResources.value)[number]>>(() => [
  { title: t('page.performance.table.resourceUrl'), key: 'url', ellipsis: { tooltip: true } },
  { title: t('page.performance.table.resourceCount'), key: 'count', width: 110 },
  {
    title: t('page.performance.table.resourceP75'),
    key: 'p75DurationMs',
    width: 140,
    render: (r) => `${r.p75DurationMs} ms`,
  },
]);

onMounted(() => void load());
</script>

<template>
  <AppShell>
    <div class="prism-page" style="max-width: 1180px">
      <n-page-header :title="t('page.performance.title')" :subtitle="t('page.performance.subtitle')" />

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.performance.filtersTitle') }}</n-text>
            <n-space :size="10">
              <n-button secondary @click="() => void load()">{{ t('page.performance.refresh') }}</n-button>
            </n-space>
          </div>
        </template>

        <n-grid :x-gap="12" :y-gap="12" cols="1 s:2 m:3 l:6" responsive="screen">
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.performance.filter.projectKey')" label-placement="top">
              <n-input v-model:value="filters.projectKey" size="medium" clearable :placeholder="t('page.performance.filter.pkPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.performance.filter.release')" label-placement="top">
              <n-input v-model:value="filters.release" size="medium" clearable :placeholder="t('page.performance.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.performance.filter.route')" label-placement="top">
              <n-input v-model:value="filters.route" size="medium" clearable :placeholder="t('page.performance.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.performance.filter.days')" label-placement="top">
              <n-input-number v-model:value="filters.days" :min="1" :max="90" style="width: 100%" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item label=" " label-placement="top">
              <n-button type="primary" size="medium" block @click="onQuery">{{ t('page.performance.filter.query') }}</n-button>
            </n-form-item>
          </n-gi>
        </n-grid>
      </n-card>

      <PrismPanelState
        :loading="loading"
        :error="error"
        :empty="!loading && !error && !data"
        :empty-text="filters.projectKey.trim() ? t('page.performance.empty') : t('page.performance.needProjectKey')"
      >
        <n-card style="margin-top: 14px" segmented class="prism-panel">
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
              <n-text strong>{{ t('page.performance.topRoutes') }}</n-text>
              <n-tag size="small" :bordered="false" type="info">{{ topRoutes.length }}</n-tag>
            </div>
          </template>
          <n-data-table :columns="routeCols" :data="topRoutes" :bordered="false" striped size="small" />
        </n-card>

        <n-card style="margin-top: 14px" segmented class="prism-panel">
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
              <n-text strong>{{ t('page.performance.topIssues') }}</n-text>
              <n-tag size="small" :bordered="false" type="info">{{ topIssues.length }}</n-tag>
            </div>
          </template>
          <n-data-table :columns="issueCols" :data="topIssues" :bordered="false" striped size="small" />
        </n-card>

        <n-card style="margin-top: 14px" segmented class="prism-panel">
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
              <n-text strong>{{ t('page.performance.topResources') }}</n-text>
              <n-tag size="small" :bordered="false" type="info">{{ topResources.length }}</n-tag>
            </div>
          </template>
          <n-data-table :columns="resourceCols" :data="topResources" :bordered="false" striped size="small" />
        </n-card>
      </PrismPanelState>
    </div>
  </AppShell>
</template>

