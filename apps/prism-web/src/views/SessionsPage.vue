<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { NButton, NCard, NDataTable, NFormItem, NGi, NGrid, NInput, NInputNumber, NPageHeader, NSpace, NText, useMessage } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import AppShell from '../components/AppShell.vue';
import PrismPanelState from '../components/PrismPanelState.vue';
import { fetchSessions } from '../api';

const { t } = useI18n();
const message = useMessage();

const loading = ref(false);
const error = ref<string | null>(null);
const page = ref(1);
const pageSize = ref(20);
const total = ref(0);

const filters = ref<{ projectKey: string; release: string; env: string; days: number }>({
  projectKey: '',
  release: '',
  env: '',
  days: 7,
});

type Row = {
  id: string;
  projectKey: string;
  sessionId: string;
  firstSeenAt: string;
  lastSeenAt: string;
  release: string | null;
  env: string | null;
};

const rows = ref<Row[]>([]);

const columns = computed<DataTableColumns<Row>>(() => [
  { title: t('page.sessions.table.sessionId'), key: 'sessionId', width: 220, ellipsis: { tooltip: true } },
  { title: t('page.sessions.table.firstSeenAt'), key: 'firstSeenAt', width: 200 },
  { title: t('page.sessions.table.lastSeenAt'), key: 'lastSeenAt', width: 200 },
  { title: t('page.sessions.table.release'), key: 'release', width: 160, ellipsis: { tooltip: true } },
  { title: t('page.sessions.table.env'), key: 'env', width: 120, ellipsis: { tooltip: true } },
]);

async function load(): Promise<void> {
  const pk = filters.value.projectKey.trim();
  if (!pk) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  error.value = null;
  try {
    const out = await fetchSessions({
      projectKey: pk,
      days: filters.value.days,
      ...(filters.value.release ? { release: filters.value.release } : {}),
      ...(filters.value.env ? { env: filters.value.env } : {}),
      page: page.value,
      pageSize: pageSize.value,
    });
    rows.value = out.items;
    total.value = out.total;
    page.value = out.page;
    pageSize.value = out.pageSize;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    error.value = msg;
    message.error(msg);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

function onQuery(): void {
  page.value = 1;
  void load();
}

function onUpdatePage(p: number): void {
  page.value = p;
  void load();
}

function onUpdatePageSize(s: number): void {
  pageSize.value = s;
  page.value = 1;
  void load();
}

onMounted(() => void load());
</script>

<template>
  <AppShell>
    <div class="prism-page" style="max-width: 1180px">
      <n-page-header :title="t('page.sessions.title')" :subtitle="t('page.sessions.subtitle')" />

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.sessions.filtersTitle') }}</n-text>
            <n-space :size="10">
              <n-button secondary @click="() => void load()">{{ t('page.sessions.refresh') }}</n-button>
            </n-space>
          </div>
        </template>

        <n-grid :x-gap="12" :y-gap="12" cols="1 s:2 m:3 l:6" responsive="screen">
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.sessions.filter.projectKey')" label-placement="top">
              <n-input v-model:value="filters.projectKey" size="medium" clearable :placeholder="t('page.sessions.filter.pkPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.sessions.filter.release')" label-placement="top">
              <n-input v-model:value="filters.release" size="medium" clearable :placeholder="t('page.sessions.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.sessions.filter.env')" label-placement="top">
              <n-input v-model:value="filters.env" size="medium" clearable :placeholder="t('page.sessions.filter.optionalPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.sessions.filter.days')" label-placement="top">
              <n-input-number v-model:value="filters.days" :min="1" :max="90" style="width: 100%" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item label=" " label-placement="top">
              <n-button type="primary" size="medium" block @click="onQuery">{{ t('page.sessions.filter.query') }}</n-button>
            </n-form-item>
          </n-gi>
        </n-grid>
      </n-card>

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
            <n-text strong>{{ t('page.sessions.listTitle') }}</n-text>
            <n-text depth="3" style="font-size: 12px">{{ t('page.sessions.listHint') }}</n-text>
          </div>
        </template>

        <PrismPanelState
          :loading="loading"
          :error="error"
          :empty="!loading && !error && rows.length === 0"
          :empty-text="filters.projectKey.trim() ? t('page.sessions.empty') : t('page.sessions.needProjectKey')"
        >
          <n-data-table
            :columns="columns"
            :data="rows"
            :bordered="false"
            striped
            size="small"
            :pagination="{
              page,
              pageSize,
              itemCount: total,
              showSizePicker: true,
              pageSizes: [10, 20, 50, 100],
              onUpdatePage: onUpdatePage,
              onUpdatePageSize: onUpdatePageSize,
            }"
            :row-key="(r) => r.id"
          />
        </PrismPanelState>
      </n-card>
    </div>
  </AppShell>
</template>

