// Lesson history — save and replay lesson board content (localStorage-backed)

const key = (id) => `buse_lessons_${id}`
const MAX = 60

export function saveLessonToHistory(studentId, { moduleCode, moduleName, topic, sections }) {
  const history = getLessonHistory(studentId)
  // Replace existing entry for same module+topic so we don't stack duplicates
  const filtered = history.filter(h => !(h.moduleCode === moduleCode && h.topic === topic))
  const entry = {
    id: crypto.randomUUID(),
    moduleCode,
    moduleName,
    topic,
    sections, // [{key, icon, label, color, content}]
    savedAt: Date.now(),
  }
  const updated = [entry, ...filtered].slice(0, MAX)
  localStorage.setItem(key(studentId), JSON.stringify(updated))
}

export function getLessonHistory(studentId) {
  try { return JSON.parse(localStorage.getItem(key(studentId))) || [] }
  catch { return [] }
}

export function getTopicHistory(studentId, moduleCode, topic) {
  return getLessonHistory(studentId).filter(h => h.moduleCode === moduleCode && h.topic === topic)
}

export function clearLessonHistory(studentId) {
  localStorage.removeItem(key(studentId))
}
