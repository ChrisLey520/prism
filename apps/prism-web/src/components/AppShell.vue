<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { NButton, NLayout, NLayoutContent, NLayoutHeader, NSelect, NSpace, NText } from 'naive-ui';
import { useI18n } from 'vue-i18n';
import { persistLocale, type SupportLocale } from '../i18n';

const route = useRoute();
const router = useRouter();
const { t, locale } = useI18n();

const title = computed(() => {
  if (route.path.startsWith('/settings')) return t('page.settings.title');
  if (route.path.startsWith('/performance')) return t('page.performance.title');
  if (route.path.startsWith('/vitals')) return t('page.vitals.title');
  if (route.path.startsWith('/releases')) return t('page.releaseHealth.title');
  if (route.path.startsWith('/sessions')) return t('page.sessions.title');
  if (route.path.startsWith('/issues/')) return t('page.issueDetail.title');
  if (route.path.startsWith('/issues')) return t('page.issues.title');
  if (route.path.startsWith('/events/')) return t('page.eventDetail.title');
  return t('page.events.title');
});

function go(path: string): void {
  void router.push(path);
}

const localeOptions = computed(() => [
  { label: t('lang.zhCN'), value: 'zh-CN' },
  { label: t('lang.zhTW'), value: 'zh-TW' },
  { label: t('lang.enUS'), value: 'en-US' },
]);

function onChangeLocale(next: string): void {
  if (next !== 'zh-CN' && next !== 'zh-TW' && next !== 'en-US') return;
  locale.value = next as SupportLocale;
  persistLocale(next as SupportLocale);
}
</script>

<template>
  <n-layout class="prism-shell" embedded>
    <n-layout-header bordered style="backdrop-filter: blur(10px); background: rgba(250, 250, 250, 0.75)">
      <div class="prism-page" style="padding-top: 14px; padding-bottom: 14px">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 16px">
          <div style="display: flex; flex-direction: column; gap: 2px; min-width: 0">
            <div style="display: flex; align-items: baseline; gap: 10px; min-width: 0">
              <n-text strong style="font-size: 16px; letter-spacing: -0.2px">{{ t('app.brand') }}</n-text>
              <n-text depth="3" style="font-size: 12px; white-space: nowrap">{{ t('app.product') }}</n-text>
            </div>
            <n-text depth="2" style="font-size: 13px; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">
              {{ title }}
            </n-text>
          </div>

          <n-space :size="10" align="center" wrap>
            <n-button quaternary :type="route.path === '/' ? 'primary' : 'default'" @click="() => go('/')">{{ t('nav.events') }}</n-button>
            <n-button quaternary :type="route.path.startsWith('/performance') ? 'primary' : 'default'" @click="() => go('/performance')">
              {{ t('nav.performance') }}
            </n-button>
            <n-button quaternary :type="route.path.startsWith('/vitals') ? 'primary' : 'default'" @click="() => go('/vitals')">
              {{ t('nav.vitals') }}
            </n-button>
            <n-button quaternary :type="route.path.startsWith('/releases') ? 'primary' : 'default'" @click="() => go('/releases')">
              {{ t('nav.releases') }}
            </n-button>
            <n-button quaternary :type="route.path.startsWith('/sessions') ? 'primary' : 'default'" @click="() => go('/sessions')">
              {{ t('nav.sessions') }}
            </n-button>
            <n-button quaternary :type="route.path.startsWith('/issues') ? 'primary' : 'default'" @click="() => go('/issues')">
              {{ t('nav.issues') }}
            </n-button>
            <n-button quaternary :type="route.path.startsWith('/settings') ? 'primary' : 'default'" @click="() => go('/settings')">
              {{ t('nav.settings') }}
            </n-button>
            <n-select
              :value="locale"
              :options="localeOptions"
              style="width: 120px"
              size="small"
              @update:value="onChangeLocale"
            />
          </n-space>
        </div>
      </div>
    </n-layout-header>

    <n-layout-content>
      <slot />
    </n-layout-content>
  </n-layout>
</template>
