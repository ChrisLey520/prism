<script setup lang="ts">
import { computed, h, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { NButton, NCard, NDataTable, NFormItem, NGrid, NGi, NInput, NSelect, NTag, NText } from 'naive-ui';
import { useMessage } from 'naive-ui';
import type { DataTableColumns, SelectOption } from 'naive-ui';
import { useRouter } from 'vue-router';
import AppShell from '../components/AppShell.vue';
import PrismPanelState from '../components/PrismPanelState.vue';
import { fetchIssues } from '../api';

type IssueRow = {
  id: string;
  projectKey: string;
  fingerprint: string;
  title: string;
  status: string;
  firstSeenAt: string;
  lastSeenAt: string;
  totalCount: number;
  lastEventId: string | null;
};

const { t } = useI18n();
const router = useRouter();
const message = useMessage();

const loading = ref(false);
const error = ref<string | null>(null);
const rows = ref<IssueRow[]>([]);
const total = ref(0);
const page = ref(1);
const pageSize = ref(20);

const filters = ref<{ projectKey: string; status: string; q: string }>({
  projectKey: '',
  status: '',
  q: '',
});

const statusOptions = computed<SelectOption[]>(() => [
  { label: t('page.issues.filter.statusAll'), value: '' },
  { label: t('page.issues.status.open'), value: 'open' },
  { label: t('page.issues.status.ignored'), value: 'ignored' },
  { label: t('page.issues.status.resolved'), value: 'resolved' },
]);

function statusTagType(s: string): 'default' | 'error' | 'info' | 'success' | 'warning' | 'primary' {
  if (s === 'open') return 'error';
  if (s === 'resolved') return 'success';
  if (s === 'ignored') return 'default';
  return 'default';
}

function fmtTs(s: string): string {
  try {
    return new Date(s).toLocaleString();
  } catch {
    return s;
  }
}

const maxCount = computed(() => Math.max(1, ...rows.value.map((r) => r.totalCount)));

async function load(): Promise<void> {
  loading.value = true;
  error.value = null;
  try {
    const out = await fetchIssues({
      projectKey: filters.value.projectKey || undefined,
      status: filters.value.status ? filters.value.status : undefined,
      q: filters.value.q || undefined,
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

const columns = computed<DataTableColumns<IssueRow>>(() => [
  {
    title: t('page.issues.col.status'),
    key: 'status',
    width: 110,
    render(row) {
      return h(
        NTag,
        { size: 'small', type: statusTagType(row.status), bordered: false },
        { default: () => t(`page.issues.status.${row.status}`) },
      );
    },
  },
  {
    title: t('page.issues.col.title'),
    key: 'title',
    render(row) {
      return h('div', { style: 'display:flex;flex-direction:column;gap:2px;min-width:0' }, [
        h(
          NText,
          { strong: true, style: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis' },
          { default: () => row.title },
        ),
        h(
          NText,
          { depth: 3, style: 'font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis' },
          { default: () => `${row.projectKey} · ${row.fingerprint.slice(0, 10)}` },
        ),
      ]);
    },
  },
  { title: t('page.issues.col.count'), key: 'totalCount', width: 110 },
  {
    title: t('page.issues.col.trend'),
    key: 'trend',
    width: 140,
    render(row) {
      const pct = Math.max(0, Math.min(1, row.totalCount / maxCount.value));
      return h('div', { style: 'height:10px;width:120px;border-radius:999px;background:rgba(255,255,255,0.06);overflow:hidden' }, [
        h('div', {
          style: `height:100%;width:${Math.round(pct * 100)}%;background:linear-gradient(90deg, rgba(129,140,248,0.95) 0%, rgba(56,189,248,0.55) 60%, rgba(244,114,182,0.35) 100%);`,
        }),
      ]);
    },
  },
  {
    title: t('page.issues.col.lastSeen'),
    key: 'lastSeenAt',
    width: 190,
    render: (r) => fmtTs(r.lastSeenAt),
  },
]);

function onRowClick(r: IssueRow): void {
  void router.push(`/issues/${encodeURIComponent(r.id)}`);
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

onMounted(() => {
  void load();
});
</script>

<template>
  <AppShell>
    <div class="prism-page" style="padding: 18px 0 28px">
      <n-card class="prism-panel" :title="t('page.issues.title')" size="medium">
        <template #header-extra>
          <n-text depth="3" style="font-size: 12px">{{ t('page.issues.subtitle') }}</n-text>
        </template>

        <n-grid :x-gap="12" :y-gap="12" cols="1 s:2 m:3 l:6" responsive="screen" style="margin-bottom: 12px">
          <n-gi>
            <n-form-item :label="t('page.issues.filter.projectKey')" label-placement="top">
              <n-input v-model:value="filters.projectKey" clearable :placeholder="t('page.issues.filter.projectKeyPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item :label="t('page.issues.filter.status')" label-placement="top">
              <n-select v-model:value="filters.status" :options="statusOptions" />
            </n-form-item>
          </n-gi>
          <n-gi span="2 m:2 l:2">
            <n-form-item :label="t('page.issues.filter.q')" label-placement="top">
              <n-input v-model:value="filters.q" clearable :placeholder="t('page.issues.filter.qPlaceholder')" />
            </n-form-item>
          </n-gi>
          <n-gi>
            <n-form-item label=" " label-placement="top">
              <n-button type="primary" block @click="onQuery">{{ t('page.issues.filter.query') }}</n-button>
            </n-form-item>
          </n-gi>
        </n-grid>

        <PrismPanelState
          :loading="loading"
          :error="error"
          :empty="!loading && !error && rows.length === 0"
          :empty-text="t('page.issues.empty')"
        >
          <n-data-table
            :columns="columns"
            :data="rows"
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
            @row-click="onRowClick"
          />
        </PrismPanelState>
      </n-card>
    </div>
  </AppShell>
</template>

