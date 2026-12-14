<script setup lang="ts">
/** 確認視窗（鍵盤、滑鼠、觸控都能按；預設選在「取消」比較安全） */
const { req, answer } = useNavConfirmState()
watch(req, (r) => {
  if (r) {
    useGameFx().sfx('warn')
    navRefresh()
  }
})
</script>

<template>
  <div v-if="req" :key="req.id" class="confirm" data-nav-scope @click.self="answer(false)">
    <section class="box px-panel px-panel--hot">
      <p class="text">{{ req.text }}</p>
      <div class="btns">
        <button type="button" class="px-btn px-btn--ghost text-lg" data-nav-default data-nav-back @click="answer(false)">
          {{ req.cancel }}
        </button>
        <button type="button" class="px-btn text-lg" @click="answer(true)">{{ req.ok }}</button>
      </div>
      <p class="hint kb-only">鍵盤：方向鍵或 WASD 選擇・Enter 確定・Esc 取消</p>
    </section>
  </div>
</template>

<style scoped>
.confirm {
  position: fixed;
  inset: 0;
  z-index: 8500;
  display: grid;
  place-items: center;
  padding: 1.5rem;
  background: rgba(5, 4, 26, 0.8);
}
.box {
  width: min(520px, 100%);
  padding: 1.75rem 1.75rem 1.25rem;
  text-align: center;
}
.text {
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--c-white);
}
.btns {
  margin-top: 1.5rem;
  display: flex;
  justify-content: center;
  gap: 1.25rem;
}
.hint {
  margin-top: 1.25rem;
  font-size: 12px;
  color: var(--c-dim);
}
</style>
