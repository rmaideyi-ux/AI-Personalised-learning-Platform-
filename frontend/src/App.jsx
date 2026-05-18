import { useState, useEffect, useCallback } from 'react'
import AuthPage       from './pages/AuthPage.jsx'
import Dashboard      from './pages/Dashboard.jsx'
import LecturerPage   from './pages/LecturerPage.jsx'
import QuizPage       from './pages/QuizPage.jsx'
import NotesPage      from './pages/NotesPage.jsx'
import ProgressPage   from './pages/ProgressPage.jsx'
import EssayPage      from './pages/EssayPage.jsx'
import FlashcardsPage from './pages/FlashcardsPage.jsx'
import ProjectPage    from './pages/ProjectPage.jsx'
import Sidebar        from './components/Sidebar.jsx'
import Topbar         from './components/Topbar.jsx'
import { getStudent, healthCheck } from './lib/api.js'
import { getModules } from './lib/curriculum.js'
import { getGameData } from './lib/gamification.js'

export default function App() {
  const [student, setStudent]       = useState(null)
  const [modules, setModules]       = useState([])
  const [currentMod, setCurrentMod] = useState(null)
  const [currentTopic, setTopic]    = useState(null)
  const [view, setView]             = useState('dashboard')
  const [progress, setProgress]     = useState({})
  const [online, setOnline]         = useState(true)
  const [ragChunks, setRagChunks]   = useState(0)
  const [gameData, setGameData]     = useState(null)

  // Poll online status
  useEffect(() => {
    const check = async () => setOnline(await healthCheck())
    check()
    const id = setInterval(check, 8000)
    return () => clearInterval(id)
  }, [])

  // Listen for XP events dispatched by any page
  useEffect(() => {
    if (!student) return
    const handler = () => setGameData(getGameData(student.id))
    window.addEventListener('buse-xp', handler)
    return () => window.removeEventListener('buse-xp', handler)
  }, [student])

  const handleLogin = useCallback(async (studentData) => {
    const { degData, mods } = getModules(studentData.degree, studentData.year, studentData.sem)
    let savedProgress = {}
    try {
      const saved = await getStudent(studentData.id)
      savedProgress = saved.progress || {}
    } catch {}
    const initialProgress = {}
    mods.forEach(m => {
      initialProgress[m.code] = savedProgress[m.code] || {
        pct: 0, scores: [], essays: [],
        mastery: Object.fromEntries(m.topics.map(t => [t, 'average'])),
      }
    })
    const sd = { ...studentData, degName: degData.name }
    setStudent(sd)
    setModules(mods)
    setCurrentMod(mods[0] || null)
    setProgress(initialProgress)
    setGameData(getGameData(studentData.id))
    setView('dashboard')
  }, [])

  const navigate = useCallback((v, mod = null) => {
    if (mod) setCurrentMod(mod)
    setView(v)
  }, [])

  const updateProgress = useCallback((modCode, updates) => {
    setProgress(prev => ({ ...prev, [modCode]: { ...(prev[modCode] || {}), ...updates } }))
  }, [])

  if (!student) return <AuthPage onLogin={handleLogin} />

  const viewProps = { student, modules, currentMod, setCurrentMod, currentTopic, setTopic, progress, updateProgress, navigate, online, ragChunks, setRagChunks }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      <Topbar student={student} online={online} ragChunks={ragChunks} navigate={navigate} gameData={gameData} />
      <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
        <Sidebar modules={modules} currentMod={currentMod} view={view} navigate={navigate} progress={progress} />
        <main style={{ flex: 1, overflowY: 'auto', background: 'var(--bg3)' }}>
          {view === 'dashboard'   && <Dashboard    {...viewProps} gameData={gameData} />}
          {view === 'lecturer'    && <LecturerPage {...viewProps} />}
          {view === 'quiz'        && <QuizPage     {...viewProps} />}
          {view === 'essays'      && <EssayPage    {...viewProps} />}
          {view === 'flashcards'  && <FlashcardsPage {...viewProps} />}
          {view === 'notes'       && <NotesPage    {...viewProps} />}
          {view === 'projects'    && <ProjectPage  {...viewProps} />}
          {view === 'progress'    && <ProgressPage {...viewProps} />}
        </main>
      </div>
    </div>
  )
}
