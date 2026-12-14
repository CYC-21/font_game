/** 秒數 → 「分:秒」（倒數計時用） */
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

/** 秒數 → 「分:秒.十分之一秒」（計時賽成績用，例如 1:05.3） */
export function formatTime(sec: number): string {
  const t = Math.max(0, Math.round(sec * 10))
  const m = Math.floor(t / 600)
  const s = Math.floor((t % 600) / 10)
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`
}
