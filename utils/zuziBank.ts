/**
 * 工人智慧題庫：直接編輯 assets/zuzi/題庫.md，一行一題。
 * 空行、# 開頭的行會略過；行首的「- 」「1. 」清單符號會自動拿掉。
 */
import raw from '~/assets/zuzi/題庫.md?raw'

export const ZUZI_WORDS: string[] = [
  ...new Set(
    (raw as string)
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '').replace(/\s+/g, ''))
      .filter((l) => l && !l.startsWith('#') && [...l].length >= 2 && [...l].length <= 6),
  ),
]

const RECENT_KEY = 'arcade.zuzi.recent'
/** 這台電腦最近出過的題目不重複出（題庫的一半以內） */
const RECENT_MAX = 20

export function pickWord(skip: readonly string[] = []): string {
  let recent: string[] = []
  try {
    recent = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
  } catch {}
  const keep = Math.min(RECENT_MAX, Math.floor(ZUZI_WORDS.length / 2))
  const pool = ZUZI_WORDS.filter((w) => !skip.includes(w) && !recent.slice(-keep).includes(w))
  const list = pool.length ? pool : ZUZI_WORDS.filter((w) => !skip.includes(w))
  const word = list[Math.floor(Math.random() * list.length)] ?? ZUZI_WORDS[0]!
  localStorage.setItem(RECENT_KEY, JSON.stringify([...recent, word].slice(-RECENT_MAX)))
  return word
}
