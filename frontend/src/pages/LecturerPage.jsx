import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sendChat, updateProgress as saveProgress } from '../lib/api.js'

const SECTION_DEFS = [
  { key: 'LEARNING OBJECTIVE', icon: '🎯', label: 'Learning Objective', color: '#ffd700' },
  { key: 'KEY CONCEPTS',       icon: '💡', label: 'Key Concepts',        color: '#87ceeb' },
  { key: 'CLASS EXAMPLE',      icon: '🌍', label: 'Real-World Example',  color: '#90ee90' },
  { key: 'COMMON MISTAKE',     icon: '⚠️', label: 'Watch Out!',          color: '#ffa07a' },
  { key: 'SUMMARY',            icon: 'S', label: 'Topic Summary',         color: '#c4b5fd' },
  { key: 'KNOWLEDGE CHECK',    icon: '?', label: 'End-of-Topic Check',    color: '#ffb3de' },
  { key: 'CLASS CHECK',        icon: '✋', label: 'Class Check',          color: '#ffb3de' },
]

function parseSections(text) {
  const result = []
  for (let i = 0; i < SECTION_DEFS.length; i++) {
    const s = SECTION_DEFS[i]
    const marker = s.key + ':'
    const start = text.indexOf(marker)
    if (start === -1) continue
    const from = start + marker.length
    let to = text.length
    for (let j = i + 1; j < SECTION_DEFS.length; j++) {
      const nm = SECTION_DEFS[j].key + ':'
      const idx = text.indexOf(nm, from)
      if (idx !== -1 && idx < to) to = idx
    }
    const content = text.slice(from, to).trim()
    if (content) result.push({ ...s, content })
  }
  return result.length
    ? result
    : [{ key: 'LESSON', icon: '📖', label: 'Lesson', color: '#f0ede0', content: text.trim() }]
}

// hand state: 'idle' → 'raised' → 'permitted'
const HAND_IDLE      = 'idle'
const HAND_RAISED    = 'raised'
const HAND_PERMITTED = 'permitted'

export default function LecturerPage({
  currentMod, modules, progress, updateProgress,
  student, online, currentTopic, setTopic: setGlobalTopic,
}) {
  const mod       = currentMod || modules[0]
  const firstName = (student?.name || 'Student').split(' ')[0]
  const degName   = student?.degName || ''

  const [topic, setLocalTopic] = useState(currentTopic || mod?.topics?.[0] || '')

  // board
  const [mode, setMode]                     = useState('idle')
  const [lessonSections, setLessonSections] = useState([])
  const [sectionIdx, setSectionIdx]         = useState(0)
  const [displayedText, setDisplayedText]   = useState('')
  const [isTyping, setIsTyping]             = useState(false)
  const [isSpeaking, setIsSpeaking]         = useState(false)

  // hand-raising
  const [handState, setHandState]   = useState(HAND_IDLE)
  const [qaInput, setQaInput]       = useState('')
  const [qaQuestion, setQaQuestion] = useState('')
  const [listening, setListening]   = useState(false)

  // check question
  const [checkInput, setCheckInput]       = useState('')
  const [checkFeedback, setCheckFeedback] = useState('')

  // module mock exam
  const [mockExamPaper, setMockExamPaper]       = useState('')
  const [mockExamAnswer, setMockExamAnswer]     = useState('')
  const [mockExamMarking, setMockExamMarking]   = useState('')
  const [mockExamLoading, setMockExamLoading]   = useState(false)

  const [chatHistory, setChatHistory] = useState([])
  const [error, setError] = useState('')

  const typeRef    = useRef(null)
  const handTimer  = useRef(null)
  const recogRef   = useRef(null)
  const boardRef   = useRef(null)
  const qaInputRef = useRef(null)

  useEffect(() => {
    if (!mod) return
    const t = currentTopic || mod.topics?.[0] || ''
    setLocalTopic(t)
    setMockExamPaper('')
    setMockExamAnswer('')
    setMockExamMarking('')
    resetBoard()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mod?.code, currentTopic])

  useEffect(() => () => {
    clearInterval(typeRef.current)
    clearTimeout(handTimer.current)
    window.speechSynthesis?.cancel()
  }, [])

  const resetBoard = () => {
    clearInterval(typeRef.current)
    clearTimeout(handTimer.current)
    window.speechSynthesis?.cancel()
    setMode('idle')
    setLessonSections([])
    setSectionIdx(0)
    setDisplayedText('')
    setIsTyping(false)
    setIsSpeaking(false)
    setHandState(HAND_IDLE)
    setQaInput('')
    setQaQuestion('')
    setCheckInput('')
    setCheckFeedback('')
    setChatHistory([])
    setError('')
  }

  const chooseTopic = (t) => {
    setLocalTopic(t)
    setGlobalTopic?.(t)
    setError('')
    resetBoard()
  }

  const weakTopics = useMemo(() => {
    if (!mod) return []
    return Object.entries(progress[mod.code]?.mastery || {})
      .filter(([, v]) => v === 'weak').map(([k]) => k)
  }, [mod, progress])

  const studentContext = useMemo(() => {
    if (!mod) return null
    const scores = progress[mod.code]?.scores || []
    const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : 60
    return { avg_score: avg, weak_topics: weakTopics, degree: student.degree, year: student.year }
  }, [mod, progress, student, weakTopics])

  // ── Speech ──────────────────────────────────────────────────────────────────
  const speak = useCallback((text) => {
    if (!window.speechSynthesis) return
    window.speechSynthesis.cancel()
    const clean = text.replace(/[*#_`•\-]/g, ' ').replace(/\s+/g, ' ').trim()
    const utter = new SpeechSynthesisUtterance(clean.slice(0, 900))
    utter.rate = 0.88
    utter.pitch = 1.05
    utter.onstart  = () => setIsSpeaking(true)
    utter.onend    = () => setIsSpeaking(false)
    utter.onerror  = () => setIsSpeaking(false)
    window.speechSynthesis.speak(utter)
  }, [])

  // ── Typewriter ───────────────────────────────────────────────────────────────
  const startTypewriter = useCallback((text, onDone) => {
    clearInterval(typeRef.current)
    setDisplayedText('')
    setIsTyping(true)
    let pos = 0
    typeRef.current = setInterval(() => {
      pos = Math.min(pos + 4, text.length)
      setDisplayedText(text.slice(0, pos))
      if (boardRef.current) boardRef.current.scrollTop = boardRef.current.scrollHeight
      if (pos >= text.length) {
        clearInterval(typeRef.current)
        setIsTyping(false)
        onDone?.()
      }
    }, 20)
  }, [])

  const showSection = useCallback((sections, idx) => {
    const s = sections[idx]
    if (!s) return
    setQaQuestion('')
    setCheckFeedback('')
    setCheckInput('')
    setMode('lesson')
    setSectionIdx(idx)
    startTypewriter(s.content)
    speak(s.content)
  }, [startTypewriter, speak])

  // ── Build personalised prompts ───────────────────────────────────────────────
  const weakNote = weakTopics.length
    ? `\n${firstName} has been struggling with: ${weakTopics.join(', ')}. Weave in reassurance about these if relevant.`
    : ''

  const lessonPrompt = () =>
    `You are an enthusiastic, warm university lecturer teaching ${firstName} live in a classroom at Bindura University.

Student profile: ${firstName}, Year ${student?.year} ${degName}.${weakNote}

Your style — YOU MUST follow this throughout:
• Address ${firstName} by name at least twice per section (naturally, not robotically)
• Use rhetorical questions: "Have you ever wondered...?" / "Now think about this..." / "Why do you think that is?"
• Build excitement: "Here's where it gets really interesting..." / "This is the part most students miss..."
• Use "we" and "let's": "Let's break this down together..." / "We're going to see why..."
• Use real Zimbabwean/African companies: Econet, OK Foods, Innscor, Delta Beverages, CBZ Bank, Stanbic, GetBucks, Pick n Pay Zimbabwe, Lobels, etc.
• Sound like a human talking, NOT a textbook

Now teach the topic: "${topic}" from ${mod?.name} (${mod?.code}).

Use EXACTLY these section headers, each on its own line with a colon:

LEARNING OBJECTIVE:
Open with energy — "Alright ${firstName}, today we are diving into..." then give ONE powerful outcome sentence. Make them feel excited to learn this.

KEY CONCEPTS:
3-4 concepts using • bullets. For EACH bullet: state the concept, explain it conversationally as if speaking, then add a rhetorical question or quick insight. Include one "Quick thought:" embedded prompt that makes ${firstName} reflect before moving on.

CLASS EXAMPLE:
Tell this as a vivid story set in Zimbabwe. Use a real company. Make ${firstName} the main character — "Imagine you, ${firstName}, just got hired as a junior marketing manager at Econet Wireless..." Walk through a real scenario where the concept plays out. Be specific: mention prices, decisions, consequences.

COMMON MISTAKE:
"${firstName}, I have to warn you — I have watched so many students lose marks on this exact point." Explain the misconception warmly but clearly. Tell them what to think instead. Be direct and personal.

SUMMARY:
Give a short lecturer-style recap of the whole topic. Do not merely repeat the transcript or notes. Explain what matters most, connect the ideas together, and end with one memorable exam phrase ${firstName} can reuse.

KNOWLEDGE CHECK:
This section is compulsory after every topic lesson. Start with "Alright ${firstName}, before we move to the next topic, here is your knowledge check." Ask ONE thought-provoking question that requires applying this topic, not just defining it. Do NOT answer it — let ${firstName} submit an answer for marking.`

  const examPrompt = () =>
    `You are ${firstName}'s exam coach and lecturer at Bindura University. You know their degree (${degName}, Year ${student?.year}) and you want them to ace this topic in the exam.${weakNote}

Give exam preparation coaching for "${topic}" from ${mod?.name} (${mod?.code}).

Address ${firstName} directly throughout. Be encouraging but specific. Use real Zimbabwean examples where possible.

Use EXACTLY these section headers, each on its own line with a colon:

LEARNING OBJECTIVE:
"${firstName}, here is exactly what examiners want to see on this topic..." — one focused outcome statement for exam success.

KEY CONCEPTS:
The top 3-4 examinable concepts with • bullets. For each: state what examiners look for, add a key phrase they must use in answers. Include one "Examiner tip:" embedded.

CLASS EXAMPLE:
Show a real past-style exam question format and model what a HIGH SCORING answer looks like. Be specific about structure, keywords, and marks.

COMMON MISTAKE:
"This mistake has cost students marks in every exam season I have seen." Be direct about what students write vs what they should write.

SUMMARY:
Give a concise summary of how this topic should appear in an exam answer, including structure, keywords, and how to use examples.

KNOWLEDGE CHECK:
This section is compulsory after every exam-prep topic. Give a realistic exam-style practice question for ${firstName} to try right now. Frame it as: "Okay ${firstName}, try this one before your exam:" Do NOT answer it — let ${firstName} submit an answer for marking.`

  // ── Request lesson from AI ───────────────────────────────────────────────────
  const requestLesson = async (prompt) => {
    resetBoard()
    setMode('loading')
    try {
      const result = await sendChat({
        message: prompt,
        module_code: mod.code,
        topic,
        chat_history: [],
        student_context: studentContext,
      })
      const sections = parseSections(result.answer)
      setChatHistory([
        { role: 'user', content: prompt },
        { role: 'assistant', content: result.answer },
      ])
      setLessonSections(sections)
      showSection(sections, 0)
    } catch (e) {
      setMode('idle')
      setError(`Could not load lesson: ${e.message}`)
    }
  }

  const startLesson   = () => { if (!online) { setError('Backend offline — connect to the server to start a lesson.'); return } requestLesson(lessonPrompt()) }
  const getExamTips   = () => { if (!online) { setError('Backend offline — connect to the server to get exam tips.'); return } requestLesson(examPrompt()) }

  const mockExamPrompt = () =>
    `Create a module mock exam for ${firstName} in ${mod?.name} (${mod?.code}) at Bindura University.

Module topics in order:
${mod?.topics?.map((t, i) => `Topic ${i + 1}: ${t}`).join('\n')}

Use the uploaded transcript/lecture notes as the main knowledge source. Do not simply copy the transcript; set questions that test whether the student can explain, apply, compare, and evaluate the topics.

Return a clean exam paper only, with:
MODULE MOCK EXAM
Duration: 60 minutes
Total: 50 marks
Instructions
Section A: five short-answer questions, 5 marks each
Section B: two essay/application questions, 12.5 marks each
Make sure every topic is represented at least once and show marks for each question.`

  const generateMockExam = async () => {
    if (!online) { setError('Backend offline - connect to the server to generate a mock exam.'); return }
    setMockExamLoading(true)
    setMockExamMarking('')
    setError('')
    try {
      const result = await sendChat({
        message: mockExamPrompt(),
        module_code: mod.code,
        topic: mod.name,
        chat_history: [],
        student_context: studentContext,
      })
      setMockExamPaper(result.answer)
      setMockExamAnswer('')
    } catch (e) {
      setError(`Could not generate mock exam: ${e.message}`)
    } finally {
      setMockExamLoading(false)
    }
  }

  const submitMockExam = async () => {
    const answer = mockExamAnswer.trim()
    if (!answer || !mockExamPaper || !online) return
    setMockExamLoading(true)
    setMockExamMarking('')
    try {
      const result = await sendChat({
        message: `Mark ${firstName}'s completed module mock exam immediately.

EXAM PAPER:
${mockExamPaper}

STUDENT ANSWER:
${answer}

Return the marking in this exact structure:
TOTAL MARK: [score]/50 ([percentage]%)
GRADE: [brief judgement]
QUESTION-BY-QUESTION COMMENTS:
For each question, give marks awarded, what was correct, what was missing, and one direct correction.
MARKING GUIDE:
Provide the ideal points the student should have included for each question.
NEXT REVISION PLAN:
List the exact topics to revise in order, using Topic 1, Topic 2, etc.

Be firm, fair, and specific. Award marks only for what is written.`,
        module_code: mod.code,
        topic: mod.name,
        chat_history: [],
        student_context: studentContext,
      })
      setMockExamMarking(result.answer)
      const pctMatch = result.answer.match(/\((\d+(?:\.\d+)?)%\)/)
      if (pctMatch) {
        const pct = Number(pctMatch[1])
        const prev = progress[mod.code] || {}
        updateProgress(mod.code, {
          ...prev,
          mockExams: [...(prev.mockExams || []), { score: pct, date: new Date().toISOString() }],
        })
      }
    } catch (e) {
      setError(`Could not mark mock exam: ${e.message}`)
    } finally {
      setMockExamLoading(false)
    }
  }

  const downloadMarkedExam = () => {
    const body = [
      `${mod.code} ${mod.name} - Marked Mock Exam`,
      '',
      'EXAM PAPER',
      mockExamPaper,
      '',
      'STUDENT ANSWER',
      mockExamAnswer,
      '',
      'MARKING GUIDE AND COMMENTS',
      mockExamMarking || 'Not marked yet.',
    ].join('\n')
    const blob = new Blob([body], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${mod.code}-marked-mock-exam.txt`
    a.click()
    URL.revokeObjectURL(url)
  }

  // ── Section navigation ───────────────────────────────────────────────────────
  const goNext = () => {
    const next = sectionIdx + 1
    if (next < lessonSections.length) {
      clearInterval(typeRef.current)
      window.speechSynthesis?.cancel()
      showSection(lessonSections, next)
    }
  }

  const goPrev = () => {
    const prev = sectionIdx - 1
    if (prev >= 0) {
      clearInterval(typeRef.current)
      window.speechSynthesis?.cancel()
      showSection(lessonSections, prev)
    }
  }

  const skipTyping = () => {
    if (!isTyping || !lessonSections[sectionIdx]) return
    clearInterval(typeRef.current)
    setDisplayedText(lessonSections[sectionIdx].content)
    setIsTyping(false)
  }

  // ── Raise hand flow ──────────────────────────────────────────────────────────
  const raiseHand = () => {
    if (handState !== HAND_IDLE) return
    setHandState(HAND_RAISED)
    handTimer.current = setTimeout(() => {
      setHandState(HAND_PERMITTED)
      // focus the input after transition
      setTimeout(() => qaInputRef.current?.focus(), 100)
    }, 1800)
  }

  const lowerHand = () => {
    clearTimeout(handTimer.current)
    setHandState(HAND_IDLE)
    setQaInput('')
  }

  const sendQuestion = async () => {
    const q = qaInput.trim()
    if (!q || !mod || mode === 'loading') return
    setQaInput('')
    setHandState(HAND_IDLE)
    clearInterval(typeRef.current)
    window.speechSynthesis?.cancel()
    setQaQuestion(q)
    setMode('loading')
    try {
      const result = await sendChat({
        message: `${firstName} has raised their hand and asked: "${q}"\n\nAnswer as their engaged lecturer. Address ${firstName} by name. Be clear, warm, and use a Zimbabwean/African example if helpful. Keep it focused — this is a quick classroom answer, not a full lecture.`,
        module_code: mod.code,
        topic,
        chat_history: chatHistory,
        student_context: studentContext,
      })
      setChatHistory(prev => [
        ...prev,
        { role: 'user', content: q },
        { role: 'assistant', content: result.answer },
      ])
      setMode('qa')
      startTypewriter(result.answer)
      speak(result.answer)
    } catch (e) {
      setMode('lesson')
      setError(`Could not answer question: ${e.message}`)
    }
  }

  const backToLesson = () => {
    clearInterval(typeRef.current)
    window.speechSynthesis?.cancel()
    setQaQuestion('')
    setMode('lesson')
    const s = lessonSections[sectionIdx]
    if (s) setDisplayedText(s.content)
  }

  // ── Check question ───────────────────────────────────────────────────────────
  const submitCheckAnswer = async () => {
    const ans = checkInput.trim()
    const section = lessonSections[sectionIdx]
    if (!ans || !section) return
    setMode('loading')
    try {
      const result = await sendChat({
        message: `You asked ${firstName} this end-of-topic knowledge check:\n"${section.content}"\n\n${firstName} answered:\n"${ans}"\n\nEvaluate as their lecturer in 2-3 warm, personal sentences. Start with one of: "✅ Well done, ${firstName}!" / "📝 Good try, ${firstName}!" / "🔄 Let me help you here, ${firstName}..." — then address what they got right, what needs improvement, and whether they are ready to move to the next topic. Be encouraging and specific.`,
        module_code: mod.code,
        topic,
        chat_history: chatHistory,
        student_context: studentContext,
      })
      setChatHistory(prev => [
        ...prev,
        { role: 'user', content: `My answer: ${ans}` },
        { role: 'assistant', content: result.answer },
      ])
      setCheckFeedback(result.answer)
      setMode('lesson')
      startTypewriter(result.answer)
      speak(result.answer)
    } catch (e) {
      setMode('lesson')
    }
  }

  // ── Mic ──────────────────────────────────────────────────────────────────────
  const toggleMic = () => {
    if (listening) { recogRef.current?.stop(); setListening(false); return }
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SR) { alert('Voice input not supported in this browser'); return }
    const r = new SR()
    r.lang = 'en-ZW'
    r.interimResults = false
    r.onresult = e => { setQaInput(e.results[0][0].transcript); setListening(false) }
    r.onerror = r.onend = () => setListening(false)
    recogRef.current = r
    r.start()
    setListening(true)
  }

  // ── Mark mastery ─────────────────────────────────────────────────────────────
  const markTopic = async (mastery) => {
    if (!mod || !topic) return
    const prev = progress[mod.code] || {}
    updateProgress(mod.code, {
      ...prev,
      mastery: { ...(prev.mastery || {}), [topic]: mastery },
      pct: Math.min(100, (prev.pct || 0) + (mastery === 'strong' ? 3 : 0)),
    })
    if (online) {
      try { await saveProgress({ student_id: student.id, module_code: mod.code, topic, mastery }) } catch {}
    }
  }

  // ── Derived ──────────────────────────────────────────────────────────────────
  if (!mod) return <div style={{ padding: '1.25rem', color: 'var(--text2)' }}>No course selected.</div>

  const moduleProgress  = progress[mod.code] || {}
  const mastery         = moduleProgress.mastery?.[topic] || 'average'
  const curSection      = lessonSections[sectionIdx]
  const isCheckSection  = curSection?.key === 'CLASS CHECK' || curSection?.key === 'KNOWLEDGE CHECK'
  const showHandArea    = (mode === 'lesson' || mode === 'idle' || (mode === 'qa' && !isTyping)) && handState !== HAND_IDLE
  const transcriptText  = lessonSections.map(s => `${s.label.toUpperCase()}\n${s.content}`).join('\n\n')

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', height: '100%' }}>

      {/* ── Sidebar ── */}
      <aside style={{ background: 'var(--bg)', borderRight: '1px solid var(--border)', padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Course</div>
        <div style={{ fontSize: 15, fontWeight: 800, marginTop: 3 }}>{mod.code}</div>
        <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.4 }}>{mod.name}</div>

        <div style={{ marginTop: 12, height: 5, background: 'var(--bg3)', borderRadius: 4, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${moduleProgress.pct || 0}%`, background: 'var(--accent)', transition: 'width 0.4s' }} />
        </div>
        <div style={{ fontSize: 10, color: 'var(--text2)', marginTop: 4 }}>{moduleProgress.pct || 0}% complete</div>

        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: 16, marginBottom: 6 }}>Topics</div>
        {mod.topics.map((t, idx) => {
          const lv     = moduleProgress.mastery?.[t] || 'average'
          const active = t === topic
          const lvCol  = lv === 'strong' ? '#059669' : lv === 'weak' ? '#dc2626' : 'var(--text3)'
          return (
            <button key={t} onClick={() => chooseTopic(t)} style={{
              width: '100%', textAlign: 'left',
              border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
              background: active ? '#eff6ff' : 'var(--bg2)',
              color: active ? 'var(--accent)' : 'var(--text)',
              borderRadius: 'var(--radius-sm)', padding: '7px 9px', marginBottom: 5, cursor: 'pointer',
            }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>Topic {idx + 1}: {t}</div>
              <div style={{ fontSize: 10, color: lvCol, marginTop: 1 }}>{lv}</div>
            </button>
          )
        })}

        <div style={{ marginTop: 'auto', paddingTop: 14, borderTop: '1px solid var(--border)' }}>
          <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text3)', marginBottom: 6, textTransform: 'uppercase' }}>Mark Understanding</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => markTopic('strong')} style={{ flex: 1, padding: '6px 4px', background: '#d1fae5', color: '#065f46', border: 'none', borderRadius: 7, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>✓ Got it</button>
            <button onClick={() => markTopic('weak')}   style={{ flex: 1, padding: '6px 4px', background: '#fee2e2', color: '#991b1b', border: 'none', borderRadius: 7, fontSize: 11, fontWeight: 700, cursor: 'pointer' }}>↺ Revise</button>
          </div>
        </div>
      </aside>

      {/* ── Main classroom ── */}
      <section style={{ display: 'flex', flexDirection: 'column', minWidth: 0, overflow: 'hidden' }}>

        {/* Top bar */}
        <div style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)', padding: '10px 1rem', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 180 }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>🎓 {topic}</div>
            <div style={{ fontSize: 11, color: 'var(--text2)' }}>
              {online ? '📡 Connected' : '⚠️ Offline'} · {firstName} · mastery:{' '}
              <strong style={{ color: mastery === 'strong' ? '#059669' : mastery === 'weak' ? '#dc2626' : 'var(--text2)' }}>{mastery}</strong>
            </div>
          </div>
          <button onClick={startLesson} disabled={mode === 'loading' || !online}
            style={{ ...topBtn, background: 'var(--accent)', color: '#fff', opacity: mode === 'loading' || !online ? 0.55 : 1 }}>
            {mode === 'loading' ? '⏳ Preparing...' : '▶ Start Lesson'}
          </button>
          <button onClick={getExamTips} disabled={mode === 'loading' || !online}
            style={{ ...topBtn, opacity: mode === 'loading' || !online ? 0.55 : 1 }}>
            📝 Exam Tips
          </button>
          <button onClick={generateMockExam} disabled={mockExamLoading || !online}
            style={{ ...topBtn, opacity: mockExamLoading || !online ? 0.55 : 1 }}>
            {mockExamLoading ? 'Preparing...' : 'Module Mock Exam'}
          </button>
          {isSpeaking
            ? <button onClick={() => { window.speechSynthesis?.cancel(); setIsSpeaking(false) }} style={topBtn}>🔇 Mute</button>
            : <button onClick={() => (mode === 'qa' ? speak(displayedText) : curSection && speak(curSection.content))}
                disabled={mode === 'idle' || mode === 'loading'}
                style={{ ...topBtn, opacity: mode === 'idle' || mode === 'loading' ? 0.35 : 1 }}>
                🔊 Speak
              </button>
          }
        </div>

        {/* Board room */}
        <div style={{ flex: 1, padding: '1.25rem 1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12, background: '#0d1117' }}>

          {/* Section progress dots */}
          {lessonSections.length > 1 && (
            <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 7 }}>
              {lessonSections.map((s, i) => (
                <button key={i} onClick={() => { clearInterval(typeRef.current); window.speechSynthesis?.cancel(); showSection(lessonSections, i) }}
                  title={s.label}
                  style={{
                    height: 10, width: i === sectionIdx ? 32 : 10, borderRadius: 5, border: 'none', cursor: 'pointer',
                    background: i === sectionIdx ? s.color : i < sectionIdx ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.12)',
                    transition: 'all 0.3s ease',
                    boxShadow: i === sectionIdx ? `0 0 10px ${s.color}80` : 'none',
                  }} />
              ))}
            </div>
          )}

          {/* Section label badge */}
          {(mode === 'lesson' || mode === 'qa') && (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <span style={{
                fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase',
                padding: '4px 16px', borderRadius: 20,
                background: mode === 'qa' ? 'rgba(135,206,235,0.12)' : `${curSection?.color}18`,
                color: mode === 'qa' ? '#87ceeb' : curSection?.color,
                border: `1px solid ${mode === 'qa' ? 'rgba(135,206,235,0.3)' : `${curSection?.color}40`}`,
              }}>
                {mode === 'qa' ? `❓ ${firstName}'s Question` : `${curSection?.icon} ${curSection?.label}`}
              </span>
            </div>
          )}

          {/* ── Chalkboard ── */}
          <div ref={boardRef} style={{
            background: 'linear-gradient(160deg, #1a3d20 0%, #1e4226 60%, #162f1a 100%)',
            border: '10px solid #3d2000',
            borderRadius: 6,
            boxShadow: '0 8px 40px rgba(0,0,0,0.7), inset 0 0 100px rgba(0,0,0,0.2)',
            minHeight: 300,
            maxHeight: 430,
            padding: '2rem 2.5rem',
            position: 'relative',
            overflowY: 'auto',
          }}>
            <div style={{ position: 'absolute', bottom: -10, left: 20, right: 20, height: 6, background: 'rgba(180,130,80,0.35)', borderRadius: 3 }} />

            {/* IDLE */}
            {mode === 'idle' && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 260, gap: 12, color: 'rgba(240,237,224,0.35)', textAlign: 'center' }}>
                {error ? (
                  <div style={{ background: 'rgba(220,38,38,0.15)', border: '1px solid rgba(220,38,38,0.4)', borderRadius: 10, padding: '12px 20px', maxWidth: 420, textAlign: 'center' }}>
                    <div style={{ fontSize: 20, marginBottom: 6 }}>⚠️</div>
                    <div style={{ fontSize: 13, color: '#fca5a5', lineHeight: 1.6 }}>{error}</div>
                    <button onClick={() => setError('')} style={{ marginTop: 10, fontSize: 11, padding: '4px 12px', background: 'transparent', border: '1px solid rgba(252,165,165,0.4)', borderRadius: 6, color: 'rgba(252,165,165,0.7)', cursor: 'pointer' }}>Dismiss</button>
                  </div>
                ) : (
                  <>
                    <div style={{ fontSize: 52 }}>🎓</div>
                    <div style={{ fontSize: 19, fontWeight: 700, color: 'rgba(240,237,224,0.5)' }}>Welcome, {firstName}!</div>
                    <div style={{ fontSize: 13 }}>Click <strong style={{ color: 'rgba(240,237,224,0.6)' }}>Start Lesson</strong> to begin <em>{topic}</em></div>
                  </>
                )}
              </div>
            )}

            {/* LOADING */}
            {mode === 'loading' && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: 260, gap: 18, color: 'rgba(240,237,224,0.65)' }}>
                <div style={{ fontSize: 14, letterSpacing: '0.05em', animation: 'pulse 1.5s ease-in-out infinite' }}>✏️ Writing on the board for {firstName}...</div>
                <div style={{ display: 'flex', gap: 7 }}>
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ width: 9, height: 9, borderRadius: '50%', background: '#ffd700', animation: `bounce 1s ease-in-out ${i * 0.2}s infinite` }} />
                  ))}
                </div>
              </div>
            )}

            {/* LESSON / QA content */}
            {(mode === 'lesson' || mode === 'qa') && (
              <>
                {mode === 'qa' && qaQuestion && (
                  <div style={{ fontSize: 12, color: 'rgba(135,206,235,0.75)', fontWeight: 600, marginBottom: 6, fontStyle: 'italic' }}>
                    "{qaQuestion}"
                  </div>
                )}
                <div style={{ height: 1, background: 'rgba(240,237,224,0.15)', marginBottom: 20, borderRadius: 1 }} />
                <div style={{ fontSize: 15, lineHeight: 1.9, color: '#f0ede0', whiteSpace: 'pre-wrap', letterSpacing: '0.01em', textShadow: '0 0 6px rgba(240,237,224,0.06)' }}>
                  {displayedText}
                  {isTyping && (
                    <span style={{ display: 'inline-block', width: 2, height: '1em', background: 'rgba(240,237,224,0.8)', marginLeft: 2, verticalAlign: 'text-bottom', animation: 'blink 0.7s step-end infinite' }} />
                  )}
                </div>
              </>
            )}
          </div>

          {lessonSections.length > 0 && (
            <details open style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 10, padding: '12px 14px', color: 'rgba(255,255,255,0.78)' }}>
              <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 800, color: '#c4b5fd', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                Student Transcript
              </summary>
              <pre style={{ margin: '10px 0 0', whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 12, lineHeight: 1.7, color: 'rgba(255,255,255,0.72)' }}>
                {transcriptText}
              </pre>
            </details>
          )}

          {/* ── Section nav ── */}
          {mode === 'lesson' && lessonSections.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <button onClick={goPrev} disabled={sectionIdx === 0} style={{ ...darkBtn, opacity: sectionIdx === 0 ? 0.22 : 1 }}>← Prev</button>
              {isTyping && <button onClick={skipTyping} style={{ ...darkBtn, fontSize: 11 }}>Skip ⏩</button>}
              <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', minWidth: 40, textAlign: 'center' }}>{sectionIdx + 1} / {lessonSections.length}</span>
              <button onClick={goNext} disabled={sectionIdx === lessonSections.length - 1} style={{
                ...darkBtn,
                opacity: sectionIdx === lessonSections.length - 1 ? 0.22 : 1,
                background: sectionIdx === lessonSections.length - 2 ? 'rgba(255,179,222,0.13)' : undefined,
                color:      sectionIdx === lessonSections.length - 2 ? '#ffb3de' : undefined,
                borderColor:sectionIdx === lessonSections.length - 2 ? 'rgba(255,179,222,0.3)' : undefined,
              }}>
                {sectionIdx === lessonSections.length - 2 ? 'Knowledge Check →' : 'Next →'}
              </button>
            </div>
          )}

          {/* Back from Q&A */}
          {mode === 'qa' && !isTyping && (
            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <button onClick={backToLesson} style={darkBtn}>← Back to Lesson</button>
            </div>
          )}

          {/* ── Class Check answer ── */}
          {mode === 'lesson' && isCheckSection && !checkFeedback && !isTyping && (
            <div style={{ background: 'rgba(255,179,222,0.07)', border: '1px solid rgba(255,179,222,0.25)', borderRadius: 10, padding: '1rem' }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#ffb3de', marginBottom: 8, letterSpacing: '0.05em' }}>✍️ {firstName.toUpperCase()}'S ANSWER</div>
              <div style={{ display: 'flex', gap: 8 }}>
                <input
                  value={checkInput}
                  onChange={e => setCheckInput(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && submitCheckAnswer()}
                  placeholder="Type your answer and press Enter..."
                  style={{ flex: 1, padding: '9px 12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#f0ede0', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
                />
                <button onClick={submitCheckAnswer} disabled={!checkInput.trim()} style={{ padding: '9px 16px', background: '#ffb3de', color: '#7a0040', border: 'none', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: 'pointer', opacity: checkInput.trim() ? 1 : 0.4 }}>Submit</button>
              </div>
            </div>
          )}

          {/* ── Raise Hand ── */}
          {(mode === 'lesson' || mode === 'idle' || (mode === 'qa' && !isTyping)) && (
            <div>
              {/* IDLE — big raise hand button */}
              {handState === HAND_IDLE && (
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <button onClick={raiseHand} style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '12px 28px',
                    background: 'rgba(255,214,0,0.08)',
                    border: '1.5px solid rgba(255,214,0,0.25)',
                    borderRadius: 12,
                    color: '#ffd700',
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                    letterSpacing: '0.03em',
                    transition: 'all 0.2s',
                  }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,214,0,0.15)'; e.currentTarget.style.borderColor = 'rgba(255,214,0,0.5)' }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,214,0,0.08)'; e.currentTarget.style.borderColor = 'rgba(255,214,0,0.25)' }}
                  >
                    <span style={{ fontSize: 20 }}>✋</span>
                    Raise Your Hand
                  </button>
                </div>
              )}

              {/* RAISED — waiting for permission */}
              {handState === HAND_RAISED && (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, padding: '1.25rem', background: 'rgba(255,214,0,0.05)', border: '1px solid rgba(255,214,0,0.2)', borderRadius: 12 }}>
                  <div style={{ fontSize: 40, animation: 'bounce 0.8s ease-in-out infinite' }}>✋</div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#ffd700' }}>{firstName} is raising their hand...</div>
                  <div style={{ fontSize: 11, color: 'rgba(255,214,0,0.55)' }}>Waiting for the lecturer to call on you</div>
                  <div style={{ display: 'flex', gap: 5 }}>
                    {[0,1,2,3].map(i => (
                      <div key={i} style={{ width: 6, height: 6, borderRadius: '50%', background: '#ffd700', opacity: 0.4, animation: `pulse 1.2s ease-in-out ${i * 0.2}s infinite` }} />
                    ))}
                  </div>
                  <button onClick={lowerHand} style={{ fontSize: 11, padding: '4px 12px', background: 'transparent', border: '1px solid rgba(255,255,255,0.15)', borderRadius: 6, color: 'rgba(255,255,255,0.4)', cursor: 'pointer' }}>Lower hand</button>
                </div>
              )}

              {/* PERMITTED — lecturer called on them */}
              {handState === HAND_PERMITTED && (
                <div style={{ background: 'rgba(135,206,235,0.06)', border: '1.5px solid rgba(135,206,235,0.25)', borderRadius: 12, overflow: 'hidden' }}>
                  {/* Lecturer acknowledgement banner */}
                  <div style={{ background: 'rgba(135,206,235,0.12)', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid rgba(135,206,235,0.2)' }}>
                    <span style={{ fontSize: 20 }}>👩‍🏫</span>
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#87ceeb' }}>
                      Yes, {firstName}! Go ahead — what's your question? 😊
                    </span>
                    <button onClick={lowerHand} style={{ marginLeft: 'auto', fontSize: 11, padding: '3px 10px', background: 'transparent', border: '1px solid rgba(135,206,235,0.3)', borderRadius: 6, color: 'rgba(135,206,235,0.6)', cursor: 'pointer' }}>Cancel</button>
                  </div>
                  {/* Input area */}
                  <div style={{ padding: '12px 16px', display: 'flex', gap: 8 }}>
                    <button onClick={toggleMic} title={listening ? 'Stop' : 'Speak'} style={{ ...darkBtn, minWidth: 42, padding: '9px', background: listening ? 'rgba(220,38,38,0.15)' : undefined, color: listening ? '#f87171' : undefined }}>
                      {listening ? '🔴' : '🎙️'}
                    </button>
                    <input
                      ref={qaInputRef}
                      value={qaInput}
                      onChange={e => setQaInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && sendQuestion()}
                      placeholder={listening ? `Listening, ${firstName}...` : 'Ask your question...'}
                      style={{ flex: 1, padding: '9px 12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(135,206,235,0.2)', borderRadius: 8, color: '#f0ede0', fontSize: 13, outline: 'none', fontFamily: 'inherit' }}
                    />
                    <button onClick={sendQuestion} disabled={!qaInput.trim()} style={{ padding: '9px 16px', background: '#87ceeb', color: '#0c2d40', border: 'none', borderRadius: 8, fontWeight: 800, fontSize: 12, cursor: 'pointer', opacity: qaInput.trim() ? 1 : 0.35 }}>
                      Ask
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {(mockExamPaper || mockExamLoading) && (
            <div style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 10, padding: '1rem', color: 'rgba(255,255,255,0.82)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 13, fontWeight: 900, color: '#ffd700', letterSpacing: '0.04em', textTransform: 'uppercase' }}>Module Mock Exam</div>
                <button onClick={generateMockExam} disabled={mockExamLoading || !online} style={{ ...darkBtn, marginLeft: 'auto', opacity: mockExamLoading || !online ? 0.4 : 1 }}>
                  New Paper
                </button>
                <button onClick={downloadMarkedExam} disabled={!mockExamPaper} style={{ ...darkBtn, opacity: mockExamPaper ? 1 : 0.4 }}>
                  Download Marked Paper
                </button>
              </div>

              {mockExamLoading && (
                <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)', marginBottom: 10 }}>Preparing or marking the mock exam...</div>
              )}

              {mockExamPaper && (
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) minmax(260px, 1fr)', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#87ceeb', marginBottom: 6 }}>Exam Paper</div>
                    <pre style={{ minHeight: 220, maxHeight: 360, overflow: 'auto', margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 12, lineHeight: 1.6, padding: 12, background: 'rgba(0,0,0,0.22)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 8 }}>
                      {mockExamPaper}
                    </pre>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 800, color: '#ffb3de', marginBottom: 6 }}>Write Your Answer On The Platform</div>
                    <textarea
                      value={mockExamAnswer}
                      onChange={e => setMockExamAnswer(e.target.value)}
                      placeholder="Write your full mock exam answer here. Number your answers clearly."
                      style={{ width: '100%', minHeight: 220, resize: 'vertical', padding: 12, background: 'rgba(0,0,0,0.22)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, color: '#f0ede0', fontSize: 13, lineHeight: 1.6, outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box' }}
                    />
                    <button onClick={submitMockExam} disabled={!mockExamAnswer.trim() || mockExamLoading || !online} style={{ marginTop: 8, width: '100%', padding: '10px 12px', background: '#ffb3de', color: '#7a0040', border: 'none', borderRadius: 8, fontWeight: 900, fontSize: 12, cursor: 'pointer', opacity: mockExamAnswer.trim() && !mockExamLoading && online ? 1 : 0.4 }}>
                      Submit And Mark Immediately
                    </button>
                  </div>
                </div>
              )}

              {mockExamMarking && (
                <div style={{ marginTop: 12 }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#90ee90', marginBottom: 6 }}>Marking Guide, Marks And Comments</div>
                  <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 12, lineHeight: 1.7, padding: 12, background: 'rgba(5,150,105,0.08)', border: '1px solid rgba(144,238,144,0.25)', borderRadius: 8, color: 'rgba(255,255,255,0.78)' }}>
                    {mockExamMarking}
                  </pre>
                </div>
              )}
            </div>
          )}

        </div>
      </section>
    </div>
  )
}

const topBtn  = { padding: '7px 13px', background: 'var(--bg2)', color: 'var(--text2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 12, fontWeight: 700, cursor: 'pointer' }
const darkBtn = { padding: '7px 14px', background: 'rgba(255,255,255,0.08)', color: 'rgba(255,255,255,0.65)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }
