<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { NAlert, NButton, NCard, NCode, NDataTable, NDivider, NPageHeader, NSkeleton, NSpace, NText, useMessage } from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import AppShell from '../components/AppShell.vue';
import PrismPanelState from '../components/PrismPanelState.vue';
import { fetchEventDetail, fetchIssueDetail } from '../api';

const props = defineProps<{ id: string }>();
const { t } = useI18n();
const router = useRouter();
const message = useMessage();

const loading = ref(true);
const err = ref<string | null>(null);
const detail = ref<
  | null
  | {
      id: string;
      projectKey: string;
      fingerprint: string;
      title: string;
      status: string;
      firstSeenAt: string;
      lastSeenAt: string;
      totalCount: number;
      lastEventId: string | null;
      sampleEvent: null | {
        id: string;
        receivedAt: string;
        release: string | null;
        route: string | null;
        platform: string;
        message: string | null;
        event: unknown;
      };
    }
>(null);

const eventDetailLoading = ref(false);
const eventDetail = ref<null | {
  id: string;
  eventId: string;
  receivedAt: string;
  projectKey: string;
  event: unknown;
  symbolicatedStack?: { lines: string[]; notice: string | null } | null;
  breadcrumbs?: unknown;
}>(null);

const prettyEvent = computed(() => {
  const e = detail.value?.sampleEvent?.event;
  if (!e) return '';
  try {
    return JSON.stringify(e, null, 2);
  } catch {
    return String(e);
  }
});

type Crumb = { t?: string; category?: string; message?: string; data?: unknown };
const crumbRows = computed((): Crumb[] => {
  const b = eventDetail.value?.breadcrumbs;
  if (!Array.isArray(b)) return [];
  return b.filter((x): x is Crumb => x && typeof x === 'object');
});

const crumbColumns = computed<DataTableColumns<Crumb>>(() => [
  { title: t('page.eventDetail.crumbs.time'), key: 't', width: 180 },
  { title: t('page.eventDetail.crumbs.category'), key: 'category', width: 120 },
  { title: t('page.eventDetail.crumbs.message'), key: 'message', ellipsis: { tooltip: true } },
]);

async function loadEventDetail(id: string): Promise<void> {
  eventDetailLoading.value = true;
  try {
    eventDetail.value = await fetchEventDetail(id);
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
    eventDetail.value = null;
  } finally {
    eventDetailLoading.value = false;
  }
}

async function load(): Promise<void> {
  loading.value = true;
  err.value = null;
  try {
    detail.value = await fetchIssueDetail(props.id);
    const last = detail.value?.lastEventId;
    if (last) {
      await loadEventDetail(last);
    } else {
      eventDetail.value = null;
    }
  } catch (e) {
    err.value = e instanceof Error ? e.message : String(e);
    detail.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void load();
});
</script>

<template>
  <AppShell>
    <div class="prism-page" style="max-width: 1080px">
      <n-page-header :title="t('page.issueDetail.title')" @back="() => void router.push('/issues')">
        <template #extra>
          <n-space :size="8">
            <n-button secondary @click="() => void router.push('/issues')">{{ t('page.issueDetail.back') }}</n-button>
            <n-button v-if="detail?.lastEventId" secondary @click="() => void router.push(`/events/${encodeURIComponent(detail!.lastEventId!)}`)">
              {{ t('page.issueDetail.viewLastEvent') }}
            </n-button>
          </n-space>
        </template>
      </n-page-header>

      <n-skeleton v-if="loading" text :repeat="6" style="margin-top: 14px" />
      <n-text v-else-if="err" type="error" style="margin-top: 14px; display: block">{{ err }}</n-text>

      <template v-else-if="detail">
        <n-card style="margin-top: 14px" segmented class="prism-panel">
          <template #header>
            <div style="display: flex; flex-direction: column; gap: 6px">
              <n-text strong style="font-size: 16px">{{ detail.title }}</n-text>
              <n-text depth="3" style="font-size: 12px">
                {{ detail.projectKey }} · {{ detail.fingerprint }} · {{ t('page.issueDetail.count', { n: detail.totalCount }) }}
              </n-text>
              <n-text depth="3" style="font-size: 12px">
                {{ t('page.issueDetail.firstSeen') }}: {{ new Date(detail.firstSeenAt).toLocaleString() }} ·
                {{ t('page.issueDetail.lastSeen') }}: {{ new Date(detail.lastSeenAt).toLocaleString() }}
              </n-text>
            </div>
          </template>

          <n-divider style="margin: 10px 0" />

          <n-text strong>{{ t('page.issueDetail.sampleEvent') }}</n-text>
          <n-text v-if="!detail.sampleEvent" depth="3" style="display: block; margin-top: 6px">
            {{ t('page.issueDetail.sampleEventEmpty') }}
          </n-text>
          <template v-else>
            <n-space :size="8" style="margin-top: 8px">
              <n-button quaternary size="small" @click="() => void router.push(`/events/${encodeURIComponent(detail!.sampleEvent!.id)}`)">
                {{ t('page.issueDetail.viewSampleEvent') }}
              </n-button>
              <n-text depth="3" style="font-size: 12px">
                {{ detail.sampleEvent.platform }}
                <template v-if="detail.sampleEvent.release"> · {{ detail.sampleEvent.release }}</template>
                <template v-if="detail.sampleEvent.route"> · {{ detail.sampleEvent.route }}</template>
              </n-text>
            </n-space>
            <n-code :code="prettyEvent" language="json" show-line-numbers style="margin-top: 10px" />
          </template>
        </n-card>

        <n-card
          v-if="eventDetail?.symbolicatedStack?.notice"
          style="margin-top: 14px"
          segmented
          class="prism-panel"
          :title="t('page.eventDetail.stackNoticeTitle')"
        >
          <n-alert type="warning" :title="eventDetail.symbolicatedStack.notice" />
        </n-card>

        <n-card style="margin-top: 14px" segmented class="prism-panel" :title="t('page.eventDetail.stackTitle')">
          <PrismPanelState
            :loading="eventDetailLoading"
            :empty="!eventDetailLoading && !eventDetail?.symbolicatedStack?.lines?.length"
            :empty-text="t('page.issueDetail.noStack')"
          >
            <n-code
              language="text"
              :code="eventDetail!.symbolicatedStack!.lines.join('\n')"
              word-wrap
              style="max-height: 40vh; overflow: auto; border-radius: 12px"
            />
          </PrismPanelState>
        </n-card>

        <n-card style="margin-top: 14px" segmented class="prism-panel" :title="t('page.eventDetail.breadcrumbsTitle')">
          <PrismPanelState
            :loading="eventDetailLoading"
            :empty="!eventDetailLoading && crumbRows.length === 0"
            :empty-text="t('page.issueDetail.noBreadcrumbs')"
          >
            <n-data-table :columns="crumbColumns" :data="crumbRows" :bordered="false" size="small" striped />
          </PrismPanelState>
        </n-card>
      </template>
    </div>
  </AppShell>
</template>

