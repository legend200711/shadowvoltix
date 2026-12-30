// Pure queue helpers used by the player (kept separate so they can be unit tested).

export function shuffleArray(list, random = Math.random) {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const t = a[i]; a[i] = a[j]; a[j] = t
  }
  return a
}

/** Shuffle so that the item at `index` becomes the first entry. */
export function shuffleKeepingCurrent(list, index, random = Math.random) {
  if (!list.length) return { list: [], index: 0 }
  const current = list[index]
  const rest = list.filter((_, i) => i !== index)
  const shuffled = shuffleArray(rest, random)
  return { list: current ? [current, ...shuffled] : shuffled, index: 0 }
}

/** Restore the original order, keeping the currently playing item selected. */
export function restoreOrder(original, currentId) {
  const idx = original.findIndex(t => t && t.id === currentId)
  return { list: original.slice(), index: idx >= 0 ? idx : 0 }
}

export function insertAt(list, index, items) {
  const a = list.slice()
  a.splice(Math.max(0, Math.min(index, a.length)), 0, ...items)
  return a
}

export function removeAt(list, index) {
  if (index < 0 || index >= list.length) return list.slice()
  const a = list.slice()
  a.splice(index, 1)
  return a
}

export function moveItem(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice()
  const a = list.slice()
  const [item] = a.splice(from, 1)
  a.splice(to, 0, item)
  return a
}

/** New position of the current item after moving one entry. */
export function indexAfterMove(current, from, to) {
  if (current === from) return to
  if (from < current && to >= current) return current - 1
  if (from > current && to <= current) return current + 1
  return current
}
