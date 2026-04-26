<script setup lang="ts">
import { h, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  NButton,
  NCard,
  NDataTable,
  NDivider,
  NFormItem,
  NInput,
  NInputNumber,
  NPageHeader,
  NSpace,
  NTabPane,
  NTabs,
  NText,
  useMessage,
} from 'naive-ui';
import type { DataTableColumns } from 'naive-ui';
import { createAlertRule, createProject, fetchAlertRules, fetchProjects, rotateProjectToken, type ProjectListItem } from '../api';
import { maskIngestToken } from '../utils/mask-ingest-token';
import AppShell from '../components/AppShell.vue';
import { useI18n } from 'vue-i18n';

const router = useRouter();
const message = useMessage();
const { t } = useI18n();

const adminTokenInput = ref('');
const ADMIN_TOKEN_STORAGE_KEY = 'prism.adminToken';

const projects = ref<ProjectListItem[]>([]);
const newProjectKey = ref('');
const rules = ref<
  Array<{
    id: string;
    name: string;
    eventType: string;
    windowMinutes: number;
    threshold: number;
    silenceMinutes: number;
    enabled: boolean;
    project: { projectKey: string };
    targets: Array<{ channel: string; webhookUrl: string }>;
  }>
>([]);

const alertForm = ref({
  projectKey: '',
  name: '',
  eventType: 'error',
  windowMinutes: 5,
  threshold: 10,
  silenceMinutes: 30,
  wecomUrl: '',
  feishuUrl: '',
});

async function loadProjects(): Promise<void> {
  const r = await fetchProjects();
  projects.value = r.items;
}

async function loadRules(): Promise<void> {
  rules.value = await fetchAlertRules();
}

onMounted(async () => {
  try {
    try {
      adminTokenInput.value = localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '';
    } catch {
      // ignore
    }
    await loadProjects();
    await loadRules();
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  }
});

function saveAdminToken(): void {
  try {
    localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, adminTokenInput.value.trim());
    message.success(t('page.settings.messages.adminTokenSaved'));
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  }
}

const projectColumns: DataTableColumns<ProjectListItem> = [
  { title: t('page.settings.columns.projectKey'), key: 'projectKey' },
  {
    title: t('page.settings.columns.ingestTokenPreview'),
    key: 'ingestTokenPreview',
    width: 200,
    render(row) {
      return h(NText, { depth: 3, style: 'font-family: ui-monospace, monospace; font-size: 12px' }, { default: () => row.ingestTokenPreview });
    },
  },
  { title: t('page.settings.columns.createdAt'), key: 'createdAt', width: 220 },
  {
    title: t('page.settings.columns.actions'),
    key: 'actions',
    width: 140,
    render(row) {
      return h('span', [
        h(
          NButton,
          {
            size: 'small',
            onClick: async () => {
              try {
                const token = await rotateProjectToken(row.id);
                const preview = maskIngestToken(token.ingestToken);
                try {
                  await navigator.clipboard.writeText(token.ingestToken);
                  message.success(t('page.settings.messages.tokenRotatedCopied', { preview }));
                } catch {
                  message.info(t('page.settings.messages.ingestToken', { token: token.ingestToken }));
                  message.warning(t('page.settings.messages.tokenClipboardFailed'));
                }
                await loadProjects();
              } catch (e) {
                message.error(e instanceof Error ? e.message : String(e));
              }
            },
          },
          { default: () => t('page.settings.rotateToken') },
        ),
      ]);
    },
  },
];

async function onCreateProject(): Promise<void> {
  try {
    const p = await createProject(newProjectKey.value.trim());
    newProjectKey.value = '';
    const preview = maskIngestToken(p.ingestToken);
    try {
      await navigator.clipboard.writeText(p.ingestToken);
      message.success(t('page.settings.messages.projectCreatedCopied', { projectKey: p.projectKey, preview }));
    } catch {
      message.success(t('page.settings.messages.projectCreated', { projectKey: p.projectKey }));
      message.info(t('page.settings.messages.ingestToken', { token: p.ingestToken }));
    }
    await loadProjects();
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  }
}

async function onCreateAlert(): Promise<void> {
  const targets: Array<{ channel: 'wecom' | 'feishu'; webhookUrl: string }> = [];
  if (alertForm.value.wecomUrl.trim()) targets.push({ channel: 'wecom', webhookUrl: alertForm.value.wecomUrl.trim() });
  if (alertForm.value.feishuUrl.trim()) targets.push({ channel: 'feishu', webhookUrl: alertForm.value.feishuUrl.trim() });
  if (targets.length === 0) {
    message.warning(t('page.settings.messages.needWebhook'));
    return;
  }
  try {
    await createAlertRule({
      projectKey: alertForm.value.projectKey.trim(),
      name: alertForm.value.name,
      eventType: alertForm.value.eventType,
      windowMinutes: alertForm.value.windowMinutes,
      threshold: alertForm.value.threshold,
      silenceMinutes: alertForm.value.silenceMinutes,
      targets,
    });
    message.success(t('page.settings.messages.ruleCreated'));
    await loadRules();
  } catch (e) {
    message.error(e instanceof Error ? e.message : String(e));
  }
}

const ruleColumns: DataTableColumns<(typeof rules.value)[number]> = [
  { title: t('page.settings.ruleColumns.project'), key: 'project', render: (r) => r.project.projectKey },
  { title: t('page.settings.ruleColumns.name'), key: 'name' },
  { title: t('page.settings.ruleColumns.eventType'), key: 'eventType', width: 100 },
  { title: t('page.settings.ruleColumns.windowMinutes'), key: 'windowMinutes', width: 90 },
  { title: t('page.settings.ruleColumns.threshold'), key: 'threshold', width: 70 },
  { title: t('page.settings.ruleColumns.silenceMinutes'), key: 'silenceMinutes', width: 90 },
  {
    title: t('page.settings.ruleColumns.channels'),
    key: 'ch',
    render: (r) => r.targets.map((t2) => t2.channel).join(', '),
  },
];
</script>

<template>
  <AppShell>
    <div class="prism-page" style="max-width: 1080px">
      <n-page-header :title="t('page.settings.title')" :subtitle="t('page.settings.subtitle')" @back="() => void router.push('/')" />

      <n-card style="margin-top: 14px" segmented class="prism-panel">
        <template #header>
          <n-text strong>{{ t('page.settings.adminTokenTitle') }}</n-text>
        </template>
        <n-space vertical :size="10">
          <n-text depth="3" style="font-size: 12px; line-height: 1.55">
            {{ t('page.settings.adminTokenHint') }}
          </n-text>
          <n-space :size="12" align="end" style="flex-wrap: wrap">
            <n-form-item :label="t('page.settings.adminTokenLabel')" label-placement="top" size="small" style="min-width: 320px; flex: 1">
              <n-input v-model:value="adminTokenInput" type="password" clearable />
            </n-form-item>
            <n-button secondary @click="saveAdminToken">{{ t('page.settings.save') }}</n-button>
          </n-space>
        </n-space>
      </n-card>

      <n-tabs type="segment" animated style="margin-top: 14px">
        <n-tab-pane name="projects" :tab="t('page.settings.projectsTab')">
          <n-card segmented style="margin-top: 12px" class="prism-panel">
            <template #header>
              <n-text strong>{{ t('page.settings.projectCreateTitle') }}</n-text>
            </template>
            <n-space vertical :size="12">
              <n-space :size="12" align="end" style="flex-wrap: wrap">
                <n-form-item :label="t('page.settings.projectKeyLabel')" label-placement="top" size="small" style="min-width: 280px; flex: 1">
                  <n-input v-model:value="newProjectKey" :placeholder="t('page.settings.projectKeyPlaceholder')" />
                </n-form-item>
                <n-button type="primary" @click="() => void onCreateProject()">{{ t('page.settings.create') }}</n-button>
              </n-space>
              <n-text depth="3" style="font-size: 12px; line-height: 1.5">
                {{ t('page.settings.projectCreateHelp') }}
              </n-text>
            </n-space>
          </n-card>

          <n-card segmented style="margin-top: 14px" class="prism-panel">
            <template #header>
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
                <n-text strong>{{ t('page.settings.projectListTitle') }}</n-text>
                <n-text depth="3" style="font-size: 12px">{{ t('page.settings.projectCount', { count: projects.length }) }}</n-text>
              </div>
            </template>
            <n-data-table :columns="projectColumns" :data="projects" :bordered="false" striped size="small" />
          </n-card>
        </n-tab-pane>

        <n-tab-pane name="alerts" :tab="t('page.settings.alertsTab')">
          <n-card segmented style="margin-top: 12px" class="prism-panel">
            <template #header>
              <n-text strong>{{ t('page.settings.alertCreateTitle') }}</n-text>
            </template>
            <n-space vertical :size="12">
              <n-text depth="3" style="font-size: 12px; line-height: 1.55">
                {{ t('page.settings.alertCreateHelp') }}
              </n-text>
              <n-divider style="margin: 6px 0" />

              <n-space vertical :size="10" style="width: 100%">
                <n-form-item :label="t('page.settings.alertFields.projectKey')" label-placement="top" size="small">
                  <n-input v-model:value="alertForm.projectKey" :placeholder="t('page.settings.alertFields.projectKeyInListPlaceholder')" />
                </n-form-item>
                <n-form-item :label="t('page.settings.alertFields.name')" label-placement="top" size="small">
                  <n-input v-model:value="alertForm.name" />
                </n-form-item>
                <n-form-item :label="t('page.settings.alertFields.eventType')" label-placement="top" size="small">
                  <n-input v-model:value="alertForm.eventType" />
                </n-form-item>

                <n-space :size="12" style="flex-wrap: wrap">
                  <n-form-item :label="t('page.settings.alertFields.window')" label-placement="top" size="small">
                    <n-input-number v-model:value="alertForm.windowMinutes" :min="1" :max="1440" style="width: 200px" />
                  </n-form-item>
                  <n-form-item :label="t('page.settings.alertFields.threshold')" label-placement="top" size="small">
                    <n-input-number v-model:value="alertForm.threshold" :min="1" style="width: 200px" />
                  </n-form-item>
                  <n-form-item :label="t('page.settings.alertFields.silence')" label-placement="top" size="small">
                    <n-input-number v-model:value="alertForm.silenceMinutes" :min="1" style="width: 200px" />
                  </n-form-item>
                </n-space>

                <n-form-item :label="t('page.settings.alertFields.wecom')" label-placement="top" size="small">
                  <n-input
                    v-model:value="alertForm.wecomUrl"
                    type="password"
                    show-password-on="click"
                    placeholder="https://qyapi.weixin.qq.com/..."
                  />
                </n-form-item>
                <n-form-item :label="t('page.settings.alertFields.feishu')" label-placement="top" size="small">
                  <n-input
                    v-model:value="alertForm.feishuUrl"
                    type="password"
                    show-password-on="click"
                    placeholder="https://open.feishu.cn/..."
                  />
                </n-form-item>

                <n-button type="primary" @click="() => void onCreateAlert()">{{ t('page.settings.alertFields.save') }}</n-button>
              </n-space>
            </n-space>
          </n-card>

          <n-card segmented style="margin-top: 14px" class="prism-panel">
            <template #header>
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px">
                <n-text strong>{{ t('page.settings.rulesTitle') }}</n-text>
                <n-text depth="3" style="font-size: 12px">{{ t('page.settings.rulesCount', { count: rules.length }) }}</n-text>
              </div>
            </template>
            <n-data-table :columns="ruleColumns" :data="rules" :bordered="false" striped size="small" />
          </n-card>
        </n-tab-pane>
      </n-tabs>
    </div>
  </AppShell>
</template>
