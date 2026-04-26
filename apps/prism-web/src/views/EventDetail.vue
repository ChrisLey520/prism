<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  NAlert,
  NButton,
  NCard,
  NCode,
  NDataTable,
  NDescriptions,
  NDescriptionsItem,
  NDivider,
  NPageHeader,
  NSkeleton,
  NSpace,
  NTag,
  NText,
  useMessage,
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { fetchEventDetail } from '../api';
import AppShell from '../components/AppShell.vue';
import { useI18n } from 'vue-i18n';

const props = defineProps<{ id: string }>();
const router = useRouter();
const message = useMessage();
const { t } = useI18n();
const loading = ref(true);
const detail = ref<{
  id: string;
  eventId: string;
  receivedAt: string;
  projectKey: string;
  event: unknown;
  symbolicatedStack?: { lines: string[]; notice: string | null } | null;
  breadcrumbs?: unknown;
} | null>(null);

onMounted(async () => {
  try {
    detail.value = await fetchEventDetail(props.id);
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  } finally {
    loading.value = false;
  }
});

const jsonText = computed(() => JSON.stringify(detail.value?.event ?? {}, null, 2));

function eventTypeFromPayload(): string | null {
  const ev = detail.value?.event;
  if (!ev || typeof ev !== 'object') return null;
  const t = (ev as Record<string, unknown>)['type'];
  return typeof t === 'string' ? t : null;
}

function typeTagType(t: string): 'default' | 'error' | 'info' | 'success' | 'warning' | 'primary' {
  if (t === 'error' || t === 'resource_error' || t === 'http_error') return 'error';
  if (t === 'http_slow' || t === 'timing') return 'warning';
  if (t === 'web_vital' || t === 'healthcheck') return 'info';
  return 'default';
}

type Crumb = { t?: string; category?: string; message?: string; data?: unknown };
const crumbRows = (): Crumb[] => {
  const b = detail.value?.breadcrumbs;
  if (!Array.isArray(b)) return [];
  return b.filter((x): x is Crumb => x && typeof x === 'object');
};

const crumbColumns: DataTableColumns<Crumb> = [
  { title: t('page.eventDetail.crumbs.time'), key: 't', width: 180 },
  { title: t('page.eventDetail.crumbs.category'), key: 'category', width: 120 },
  { title: t('page.eventDetail.crumbs.message'), key: 'message', ellipsis: { tooltip: true } },
];
</script>

<template>
  <AppShell>
    <div class="prism-page" style="max-width: 1080px">
      <n-page-header :title="t('page.eventDetail.title')" @back="() => void router.push('/')">
        <template #extra>
          <n-space>
            <n-button secondary @click="() => void router.push('/')">{{ t('page.eventDetail.back') }}</n-button>
          </n-space>
        </template>
      </n-page-header>

      <n-skeleton v-if="loading" text :repeat="6" style="margin-top: 14px" />

      <template v-else>
        <n-card v-if="detail" style="margin-top: 14px" segmented class="prism-panel">
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap">
              <n-text strong>{{ t('page.eventDetail.metaTitle') }}</n-text>
              <n-space v-if="eventTypeFromPayload()" :size="8" align="center">
                <n-text depth="3" style="font-size: 12px">{{ t('page.eventDetail.payloadType') }}</n-text>
                <n-tag size="small" :type="typeTagType(eventTypeFromPayload()!)" :bordered="false">
                  {{ eventTypeFromPayload() }}
                </n-tag>
              </n-space>
            </div>
          </template>

          <n-descriptions label-placement="left" :column="1" size="small" bordered>
            <n-descriptions-item :label="t('page.eventDetail.fields.id')">
              <n-text code>{{ detail.id }}</n-text>
            </n-descriptions-item>
            <n-descriptions-item :label="t('page.eventDetail.fields.eventId')">
              <n-text code>{{ detail.eventId }}</n-text>
            </n-descriptions-item>
            <n-descriptions-item :label="t('page.eventDetail.fields.receivedAt')">{{ detail.receivedAt }}</n-descriptions-item>
            <n-descriptions-item :label="t('page.eventDetail.fields.projectKey')">{{ detail.projectKey }}</n-descriptions-item>
          </n-descriptions>
        </n-card>

        <n-card
          v-if="detail?.symbolicatedStack?.notice"
          style="margin-top: 14px"
          segmented
          class="prism-panel"
          :title="t('page.eventDetail.stackNoticeTitle')"
        >
          <n-alert type="warning" :title="detail.symbolicatedStack.notice" />
        </n-card>

        <n-card
          v-if="detail?.symbolicatedStack?.lines?.length"
          style="margin-top: 14px"
          segmented
          class="prism-panel"
          :title="t('page.eventDetail.stackTitle')"
        >
          <n-code
            language="text"
            :code="detail.symbolicatedStack.lines.join('\n')"
            word-wrap
            style="max-height: 40vh; overflow: auto; border-radius: 12px"
          />
        </n-card>

        <n-card
          v-if="crumbRows().length"
          style="margin-top: 14px"
          segmented
          class="prism-panel"
          :title="t('page.eventDetail.breadcrumbsTitle')"
        >
          <n-data-table :columns="crumbColumns" :data="crumbRows()" :bordered="false" size="small" striped />
        </n-card>

        <n-card style="margin-top: 14px" segmented class="prism-panel">
          <template #header>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
              <n-text strong>{{ t('page.eventDetail.jsonTitle') }}</n-text>
              <n-text depth="3" style="font-size: 12px">{{ t('page.eventDetail.jsonHint') }}</n-text>
            </div>
          </template>

          <n-divider style="margin: 10px 0" />
          <n-code language="json" :code="jsonText" word-wrap style="max-height: 52vh; overflow: auto; border-radius: 12px" />
        </n-card>
      </template>
    </div>
  </AppShell>
</template>
