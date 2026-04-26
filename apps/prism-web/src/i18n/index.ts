import { createI18n } from 'vue-i18n';
import enUS from './locales/en-US';
import zhCN from './locales/zh-CN';
import zhTW from './locales/zh-TW';

export const SUPPORT_LOCALES = ['zh-CN', 'zh-TW', 'en-US'] as const;
export type SupportLocale = (typeof SUPPORT_LOCALES)[number];

const STORAGE_KEY = 'prism.locale';

export function getInitialLocale(): SupportLocale {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'zh-CN' || saved === 'zh-TW' || saved === 'en-US') return saved;
  const nav = navigator.language || 'en-US';
  const low = nav.toLowerCase();
  if (low.startsWith('zh-tw') || low.startsWith('zh-hk') || low.startsWith('zh-mo')) return 'zh-TW';
  if (low.startsWith('zh')) return 'zh-CN';
  return 'en-US';
}

export function persistLocale(locale: SupportLocale): void {
  localStorage.setItem(STORAGE_KEY, locale);
}

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: getInitialLocale(),
  fallbackLocale: 'en-US',
  messages: {
    'en-US': enUS,
    'zh-CN': zhCN,
    'zh-TW': zhTW,
  },
});

