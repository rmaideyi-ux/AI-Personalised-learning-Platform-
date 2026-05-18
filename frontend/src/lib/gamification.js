// Gamification — XP, levels, streaks, badges (localStorage-backed)

const key = (id) => `buse_game_${id}`

export const LEVELS = [
  { level: 1, name: 'Novice',   min: 0,    color: '#94a3b8' },
  { level: 2, name: 'Student',  min: 150,  color: '#60a5fa' },
  { level: 3, name: 'Scholar',  min: 400,  color: '#34d399' },
  { level: 4, name: 'Advanced', min: 800,  color: '#f59e0b' },
  { level: 5, name: 'Expert',   min: 1500, color: '#a78bfa' },
]

export const XP = {
  lesson:           10,
  quiz_complete:    15,
  quiz_ace:         10,   // bonus when score ≥ 80%
  essay_submit:     20,
  essay_ai_grade:    5,
  flashcard_session: 12,
  daily_streak:      5,
}

export const BADGE_DEFS = [
  { id: 'first_lesson',   icon: '🎓', label: 'First Lesson',      desc: 'Completed your first lesson' },
  { id: 'quiz_ace',       icon: '🏆', label: 'Quiz Ace',           desc: 'Scored 80%+ on a quiz' },
  { id: 'streak_5',       icon: '🔥', label: 'On Fire',            desc: '5-day study streak' },
  { id: 'essay_writer',   icon: '✍️', label: 'Essay Writer',       desc: 'Submitted your first essay' },
  { id: 'flashcard_fan',  icon: '🃏', label: 'Flashcard Fan',      desc: 'Completed a flashcard session' },
  { id: 'scholar',        icon: '⭐', label: 'Scholar',            desc: 'Reached Level 3' },
  { id: 'streak_10',      icon: '💪', label: 'Consistent',         desc: '10-day study streak' },
  { id: 'dedicated',      icon: '📚', label: 'Dedicated',          desc: 'Completed 10 lessons' },
]

function defaultData() {
  return {
    xp: 0,
    level: 1,
    streak: 0,
    lastStudyDate: null,
    badges: [],
    totalLessons: 0,
    totalQuizzes: 0,
    totalEssays: 0,
    totalFlashcardSessions: 0,
    quizHighScore: 0,
  }
}

export function getGameData(studentId) {
  try { return JSON.parse(localStorage.getItem(key(studentId))) || defaultData() }
  catch { return defaultData() }
}

function save(studentId, data) {
  localStorage.setItem(key(studentId), JSON.stringify(data))
}

function calcLevel(xp) {
  let lv = LEVELS[0]
  for (const l of LEVELS) { if (xp >= l.min) lv = l }
  return lv
}

function checkBadges(data) {
  const earned = new Set(data.badges)
  const newBadges = []

  if (data.totalLessons >= 1   && !earned.has('first_lesson'))   newBadges.push('first_lesson')
  if (data.quizHighScore >= 80  && !earned.has('quiz_ace'))       newBadges.push('quiz_ace')
  if (data.streak >= 5          && !earned.has('streak_5'))       newBadges.push('streak_5')
  if (data.streak >= 10         && !earned.has('streak_10'))      newBadges.push('streak_10')
  if (data.totalEssays >= 1     && !earned.has('essay_writer'))   newBadges.push('essay_writer')
  if (data.totalFlashcardSessions >= 1 && !earned.has('flashcard_fan')) newBadges.push('flashcard_fan')
  if (data.level >= 3           && !earned.has('scholar'))        newBadges.push('scholar')
  if (data.totalLessons >= 10   && !earned.has('dedicated'))      newBadges.push('dedicated')

  return { updated: newBadges.length > 0, newBadges }
}

export function awardXP(studentId, amount, type = '', meta = {}) {
  const data = getGameData(studentId)
  data.xp += amount

  // Update streak
  const today = new Date().toDateString()
  const yesterday = new Date(Date.now() - 86400000).toDateString()
  if (data.lastStudyDate !== today) {
    data.streak = data.lastStudyDate === yesterday ? data.streak + 1 : 1
    data.lastStudyDate = today
    data.xp += XP.daily_streak
  }

  // Update counters
  if (type === 'lesson')              data.totalLessons++
  if (type === 'quiz_complete' || type === 'quiz_ace') data.totalQuizzes++
  if (type === 'essay_submit')        data.totalEssays++
  if (type === 'flashcard_session')   data.totalFlashcardSessions++
  if (meta.quizScore != null && meta.quizScore > data.quizHighScore) data.quizHighScore = meta.quizScore

  // Level
  data.level = calcLevel(data.xp).level

  // Badges
  const { newBadges } = checkBadges(data)
  data.badges = [...new Set([...data.badges, ...newBadges])]

  save(studentId, data)

  // Notify listeners (Dashboard, Topbar)
  window.dispatchEvent(new CustomEvent('buse-xp', { detail: { data, newBadges } }))

  return { data, newBadges }
}

export function getLevelInfo(xp) { return calcLevel(xp) }

export function xpToNextLevel(xp) {
  const current = calcLevel(xp)
  const next = LEVELS.find(l => l.level === current.level + 1)
  if (!next) return { pct: 100, remaining: 0, nextName: 'Max' }
  const pct = Math.round(((xp - current.min) / (next.min - current.min)) * 100)
  return { pct, remaining: next.min - xp, nextName: next.name }
}
