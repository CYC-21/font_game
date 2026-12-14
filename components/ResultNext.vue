<script setup lang="ts">
/**
 * 結算面板底部（配合 useResultStage）：
 * 剛打開時先鎖住一下，避免連點直接跳走、看不到成績。
 */
defineProps<{
  lockLeft: number
  /** 有給：多一顆「存成圖片」（成績圖，見 utils/shareCard.ts） */
  share?: { busy: boolean; note: string }
}>()
defineEmits<{ again: []; menu: []; share: [] }>()
</script>

<template>
  <div class="result-next" :data-nav-wait="lockLeft > 0 ? '' : undefined">
    <div class="btns">
      <button class="px-btn text-lg" :class="{ waiting: lockLeft > 0 }" data-nav-default :disabled="lockLeft > 0" @click="$emit('again')">
        <template v-if="lockLeft > 0">先看一下成績… <span class="px-num">{{ lockLeft }}</span></template>
        <template v-else>▶ 再玩一次</template>
      </button>
      <button class="px-btn px-btn--ghost text-lg" :disabled="lockLeft > 0" @click="$emit('menu')">選單</button>
      <button v-if="share" class="px-btn px-btn--ghost text-lg" :disabled="lockLeft > 0 || share.busy" @click="$emit('share')">
        {{ share.busy ? '產生中…' : '⬇ 存成圖片' }}
      </button>
    </div>
    <p v-if="share?.note" class="share-note" role="status">{{ share.note }}</p>
  </div>
</template>

<style scoped>
.result-next {
  margin-top: 1.25rem;
}
.btns {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.75rem;
}
.share-note {
  margin-top: 0.5rem;
  font-size: 12px;
  color: var(--c-dim);
}
.waiting {
  min-width: 12em;
}
</style>
