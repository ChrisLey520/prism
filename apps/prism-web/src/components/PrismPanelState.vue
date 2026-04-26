<script setup lang="ts">
import { NAlert, NSpin, NText } from 'naive-ui';

const props = defineProps<{
  loading?: boolean;
  error?: string | null;
  empty?: boolean;
  emptyText?: string;
}>();
</script>

<template>
  <n-spin :show="!!props.loading">
    <n-alert v-if="props.error" type="error" :title="props.error" />
    <div v-else-if="props.empty" style="color: var(--n-text-color-3); padding: 6px 2px">
      <n-text depth="3">{{ props.emptyText ?? '-' }}</n-text>
    </div>
    <slot v-else />
  </n-spin>
</template>

