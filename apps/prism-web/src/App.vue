<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  NConfigProvider,
  NGlobalStyle,
  NMessageProvider,
  NNotificationProvider,
  dateEnUS,
  dateZhCN,
  dateZhTW,
  enUS,
  zhCN,
  zhTW,
} from 'naive-ui';
import type { GlobalThemeOverrides } from 'naive-ui';

// Naive UI 主题微调：Vercel-like（浅色、克制、细边框）
const themeOverrides: GlobalThemeOverrides = {
  common: {
    fontSize: '14px',
    fontSizeMini: '12px',
    fontSizeTiny: '12px',
    fontSizeSmall: '13px',
    fontSizeMedium: '14px',
    fontSizeLarge: '16px',
    fontSizeHuge: '18px',
    borderRadius: '12px',
    borderRadiusSmall: '10px',
    primaryColor: '#000000',
    primaryColorHover: '#111111',
    primaryColorPressed: '#000000',
    primaryColorSuppl: '#000000',
    bodyColor: '#fafafa',
    cardColor: '#ffffff',
    modalColor: '#ffffff',
    popoverColor: '#ffffff',
    borderColor: '#eaeaea',
    textColorBase: '#0a0a0a',
    textColor1: '#0a0a0a',
    textColor2: '#444444',
    textColor3: '#666666',
  },
  Card: {
    borderRadius: '14px',
    paddingMedium: '16px 16px',
    titleFontSizeMedium: '15px',
  },
  Layout: {
    color: 'transparent',
  },
  DataTable: {
    thColor: '#fafafa',
    tdColorHover: '#fafafa',
    borderColor: '#eaeaea',
  },
  PageHeader: {
    titleFontSize: '22px',
    subtitleFontSize: '13px',
  },
};

const { locale } = useI18n();
const naiveLocale = computed(() => (locale.value === 'zh-CN' ? zhCN : locale.value === 'zh-TW' ? zhTW : enUS));
const naiveDateLocale = computed(() =>
  locale.value === 'zh-CN' ? dateZhCN : locale.value === 'zh-TW' ? dateZhTW : dateEnUS,
);
</script>

<template>
  <n-config-provider :theme-overrides="themeOverrides" :locale="naiveLocale" :date-locale="naiveDateLocale">
    <n-global-style />
    <n-message-provider>
      <n-notification-provider>
        <router-view />
      </n-notification-provider>
    </n-message-provider>
  </n-config-provider>
</template>
