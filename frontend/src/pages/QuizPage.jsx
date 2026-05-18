import { useState, useEffect, useRef } from 'react'
import { getQuiz, generateAIQuiz, recordQuizResult } from '../lib/api.js'

const DIFFICULTIES = ['mixed', 'easy', 'medium', 'hard']

export default function QuizPage({ currentMod, modules, progress, updateProgress: updateProg, student, online, navigate }) {
  const mod = currentMod || modules[0]

  const [questions, setQuestions]     = useState([])
  const [idx, setIdx]                 = useState(0)
  const [score, setScore]             = useState(0)
  const [answered, setAnswered]       = useState(false)
  const [selected, setSelected]       = useState(null)
  const [loading, setLoading]         = useState(false)
  const [aiGenerated, setAiGenerated] = useState(false)
  const [started, setStarted]         = useState(false)
  const [postQuizData, setPostQuizData] = useState(null)  // adaptive result from backend

  // Config
  const [selTopic, setSelTopic]     = useState('')
  const [difficulty, setDifficulty] = useState('mixed')
  const [count, setCount]           = useState(4)

  // Per-topic tracking: { [topic]: { correct, total } }
  const topicTrackerRef = useRef({})

  useEffect(() => {
    setStarted(false)
    setQuestions([])
    setSelTopic('')
    setPostQuizData(null)
  }, [mod?.code])

  // Derive current weak topics from stored progress
  const weakTopics = Object.entries(progress[mod?.code]?.mastery || {})
    .filter(([, v]) => v === 'weak')
    .map(([t]) => t)

  // Auto-suggest easier difficulty if student has many weak topics
  const suggestedDifficulty = weakTopics.length >= 2 ? 'easy' : 'mixed'

  const loadQuiz = async (topic, diff, cnt) => {
    setLoading(true)
    setIdx(0); setScore(0); setAnswered(false); setSelected(null)
    setPostQuizData(null)
    topicTrackerRef.current = {}

    try {
      let res
      if (online) {
        try {
          res = await generateAIQuiz(mod?.code, topic || null, cnt, diff, weakTopics)
          setAiGenerated(res.source === 'ai_generated')
        } catch {
          res = await getQuiz(mod?.code || 'default', cnt)
          setAiGenerated(false)
        }
      } else {
        res = { questions: STATIC_FALLBACK[mod?.code] || STATIC_FALLBACK.default }
        setAiGenerated(false)
      }
      setQuestions(res.questions || [])
      setStarted(true)
    } finally {
      setLoading(false)
    }
  }

  const pick = (i) => {
    if (answered) return
    setAnswered(true)
    setSelected(i)

    const q = questions[idx]
    // Determine this question's topic for tracking
    const qTopic = q.topic || selTopic || mod?.code || 'General'
    if (!topicTrackerRef.current[qTopic]) {
      topicTrackerRef.current[qTopic] = { correct: 0, total: 0 }
    }
    topicTrackerRef.current[qTopic].total += 1
    if (i === q.ans) {
      topicTrackerRef.current[qTopic].correct += 1
      setScore(s => s + 1)
    }
  }

  const next = () => {
    setAnswered(false)
    setSelected(null)
    if (idx + 1 >= questions.length) finishQuiz()
    else setIdx(i => i + 1)
  }

  const finishQuiz = async () => {
    const finalScore = score + (answered && selected === questions[idx]?.ans ? 0 : 0)
    const pct = Math.round((finalScore / questions.length) * 100)
    setIdx(questions.length)

    // Update local progress
    const p = progress[mod.code] || {}
    updateProg(mod.code, {
      scores: [...(p.scores || []), pct],
      pct: Math.min(100, (p.pct || 0) + 7),
    })

    // Send detailed result to backend for adaptive mastery updates
    if (online) {
      try {
        const result = await recordQuizResult({
          student_id: student.id,
          module_code: mod.code,
          overall_score: pct,
          topic_scores: topicTrackerRef.current,
          selected_topic: selTopic || null,
        })
        setPostQuizData(result)

        // Sync updated mastery into local progress
        if (result.progress?.mastery) {
          updateProg(mod.code, { mastery: result.progress.mastery })
        }
      } catch {}
    }
  }

  // ── Config screen ─────────────────────────────────────────────────────────
  if (!started && !loading) {
    return (
      <div style={{ padding: '1.25rem' }}>
        <div style={{ maxWidth: 520, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            ✏️ Quiz — {mod?.code}: {mod?.name}
          </div>

          {/* Adaptive nudge */}
          {weakTopics.length > 0 && (
            <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 10, padding: '10px 14px' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#92400e', marginBottom: 4 }}>
                Adaptive recommendation
              </div>
              <div style={{ fontSize: 12, color: '#92400e', lineHeight: 1.6 }}>
                You're currently weak on: <strong>{weakTopics.join(', ')}</strong>.
                The quiz will focus extra questions on these areas.
              </div>
              {suggestedDifficulty === 'easy' && (
                <div style={{ fontSize: 11, color: '#b45309', marginTop: 4 }}>
                  Tip: We've suggested "Easy" difficulty to help build confidence first.
                </div>
              )}
            </div>
          )}

          <div style={card}>
            <div style={cardLabel}>Topic <span style={{ fontWeight: 400, color: 'var(--text3)' }}>(optional)</span></div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <button onClick={() => setSelTopic('')} style={chipStyle(selTopic === '')}>All topics</button>
              {mod?.topics?.map(t => {
                const m = progress[mod?.code]?.mastery?.[t]
                return (
                  <button key={t} onClick={() => setSelTopic(t)} style={chipStyle(selTopic === t)}>
                    {t}
                    {m === 'weak'   && <span style={{ marginLeft: 4, fontSize: 9, background: '#fee2e2', color: '#dc2626', padding: '1px 5px', borderRadius: 8 }}>weak</span>}
                    {m === 'strong' && <span style={{ marginLeft: 4, fontSize: 9, background: '#d1fae5', color: '#059669', padding: '1px 5px', borderRadius: 8 }}>strong</span>}
                  </button>
                )
              })}
            </div>
          </div>

          <div style={card}>
            <div style={cardLabel}>Difficulty</div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {DIFFICULTIES.map(d => (
                <button key={d} onClick={() => setDifficulty(d)} style={chipStyle(difficulty === d)}>
                  {d.charAt(0).toUpperCase() + d.slice(1)}
                  {d === suggestedDifficulty && weakTopics.length > 0 && (
                    <span style={{ marginLeft: 4, fontSize: 9, background: '#fef3c7', color: '#b45309', padding: '1px 5px', borderRadius: 8 }}>suggested</span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div style={card}>
            <div style={cardLabel}>Number of questions</div>
            <div style={{ display: 'flex', gap: 6 }}>
              {[3, 4, 5, 6].map(n => (
                <button key={n} onClick={() => setCount(n)} style={chipStyle(count === n)}>{n}</button>
              ))}
            </div>
          </div>

          {!online && (
            <div style={{ fontSize: 12, color: '#92400e', background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 8, padding: '8px 12px' }}>
              Offline — using static question bank
            </div>
          )}

          <button onClick={() => loadQuiz(selTopic, difficulty, count)}
            style={{ padding: '11px 0', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}>
            Start Quiz →
          </button>
        </div>
      </div>
    )
  }

  if (loading) return (
    <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>
      <div style={{ fontSize: 14, marginBottom: 8 }}>Generating questions from course notes…</div>
      {weakTopics.length > 0 && (
        <div style={{ fontSize: 12, color: '#b45309' }}>
          Including extra practice on: {weakTopics.slice(0, 3).join(', ')}
        </div>
      )}
    </div>
  )

  if (!questions.length) return (
    <div style={{ padding: '2rem', color: 'var(--text2)' }}>
      No questions available.
      <button onClick={() => setStarted(false)} style={{ marginLeft: 12, padding: '6px 12px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, cursor: 'pointer' }}>
        Back
      </button>
    </div>
  )

  // ── Results screen ────────────────────────────────────────────────────────
  if (idx >= questions.length) {
    const pct = Math.round((score / questions.length) * 100)
    const updatedMastery = postQuizData?.updated_mastery || {}
    const newWeakTopics  = postQuizData?.weak_topics || []

    // Build per-topic summary
    const topicSummary = Object.entries(topicTrackerRef.current).map(([topic, stats]) => ({
      topic,
      correct: stats.correct,
      total: stats.total,
      pct: Math.round((stats.correct / stats.total) * 100),
      masteryChange: updatedMastery[topic],
    })).sort((a, b) => a.pct - b.pct)

    const failedTopics = topicSummary.filter(t => t.pct < 50)
    const passedTopics = topicSummary.filter(t => t.pct >= 75)

    return (
      <div style={{ padding: '1.25rem' }}>
        <div style={{ maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 14 }}>

          {/* Score header */}
          <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '1.5rem', textAlign: 'center' }}>
            <div style={{ fontSize: 56, fontWeight: 800, color: pct >= 75 ? '#059669' : pct >= 50 ? '#d97706' : '#dc2626', lineHeight: 1 }}>
              {pct}%
            </div>
            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 6 }}>{score}/{questions.length} correct</div>
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>
              {mod?.name} · {selTopic || 'All topics'} · {difficulty}
              {aiGenerated && <span style={{ marginLeft: 6, background: '#ede9fe', color: '#5b21b6', padding: '1px 7px', borderRadius: 10, fontSize: 11 }}>from course notes</span>}
            </div>
          </div>

          {/* Topic breakdown */}
          {topicSummary.length > 0 && (
            <div style={card}>
              <div style={cardLabel}>Performance by Topic</div>
              {topicSummary.map(ts => {
                const col = ts.pct >= 75 ? '#059669' : ts.pct >= 50 ? '#d97706' : '#dc2626'
                const masteryLabel = ts.masteryChange
                  ? { weak: '↓ Now weak', average: '→ Average', strong: '↑ Now strong' }[ts.masteryChange]
                  : null
                return (
                  <div key={ts.topic} style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                      <span style={{ fontWeight: 600 }}>{ts.topic}</span>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        {masteryLabel && (
                          <span style={{ fontSize: 10, color: ts.masteryChange === 'weak' ? '#dc2626' : ts.masteryChange === 'strong' ? '#059669' : '#d97706' }}>
                            {masteryLabel}
                          </span>
                        )}
                        <span style={{ fontWeight: 700, color: col }}>{ts.correct}/{ts.total}</span>
                      </div>
                    </div>
                    <div style={{ height: 5, background: 'var(--bg3)', borderRadius: 4, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${ts.pct}%`, background: col, borderRadius: 4, transition: 'width 0.5s ease' }} />
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Adaptive feedback */}
          {failedTopics.length > 0 && (
            <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 10, padding: '14px 16px' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: '#92400e', marginBottom: 10 }}>
                Areas needing attention
              </div>
              {failedTopics.map(ft => (
                <div key={ft.topic} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '7px 0', borderBottom: '1px solid #fed7aa' }}>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: '#92400e' }}>{ft.topic}</div>
                    <div style={{ fontSize: 11, color: '#b45309' }}>{ft.correct}/{ft.total} correct — {ft.pct}%</div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => navigate('lecturer', mod)} style={actionBtn('#7c3aed')}>Study →</button>
                    <button onClick={() => { setSelTopic(ft.topic); loadQuiz(ft.topic, 'easy', 3) }} style={actionBtn('#dc2626')}>Retry</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {passedTopics.length > 0 && (
            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#065f46', marginBottom: 6 }}>
                ✅ Strong topics
              </div>
              <div style={{ fontSize: 12, color: '#065f46' }}>
                {passedTopics.map(pt => pt.topic).join(', ')}
              </div>
            </div>
          )}

          {/* All-module weak areas */}
          {newWeakTopics.length > 0 && (
            <div style={{ background: '#fee2e2', border: '1px solid #fca5a5', borderRadius: 10, padding: '12px 14px' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: '#991b1b', marginBottom: 4 }}>
                Your current weak topics in {mod?.code}
              </div>
              <div style={{ fontSize: 12, color: '#991b1b' }}>{newWeakTopics.join(' · ')}</div>
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {failedTopics.length > 0
              ? <Btn color="#dc2626" onClick={() => loadQuiz(failedTopics[0].topic, 'easy', 3)}>
                  Retry Weakest Topic
                </Btn>
              : <Btn color="var(--accent)" onClick={() => loadQuiz(selTopic, difficulty, count)}>
                  Retry Quiz
                </Btn>
            }
            <Btn color="#7c3aed" onClick={() => setStarted(false)}>Change Settings</Btn>
            <Btn color="var(--accent2)" onClick={() => navigate('lecturer')}>Continue Learning →</Btn>
          </div>
        </div>
      </div>
    )
  }

  // ── Question screen ───────────────────────────────────────────────────────
  const q = questions[idx]
  const qTopic = q.topic || selTopic || null
  return (
    <div style={{ padding: '1.25rem' }}>
      <div style={{ maxWidth: 560 }}>
        <div style={{ marginBottom: '0.875rem', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>{mod?.name}</h3>
          {aiGenerated && (
            <span style={{ fontSize: 11, background: '#ede9fe', color: '#5b21b6', padding: '2px 8px', borderRadius: 10 }}>
              from course notes
            </span>
          )}
          {qTopic && (
            <span style={{ fontSize: 11, background: 'var(--bg2)', color: 'var(--text3)', padding: '2px 8px', borderRadius: 10, border: '1px solid var(--border)' }}>
              {qTopic}
              {weakTopics.includes(qTopic) && <span style={{ marginLeft: 4, color: '#dc2626' }}>★ weak</span>}
            </span>
          )}
        </div>

        {/* Mini progress bar */}
        <div style={{ height: 3, background: 'var(--bg3)', borderRadius: 2, marginBottom: 12, overflow: 'hidden' }}>
          <div style={{ height: '100%', width: `${((idx) / questions.length) * 100}%`, background: 'var(--accent)', borderRadius: 2, transition: 'width 0.3s' }} />
        </div>

        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
          Question {idx + 1} of {questions.length} · Score: {score}/{idx}
        </div>

        <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '1.25rem' }}>
          <div style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.6, marginBottom: '1rem' }}>{q.q}</div>

          {q.opts.map((opt, i) => {
            const isAns = i === q.ans
            const isSel = i === selected
            let bg = 'var(--bg)', border = '1.5px solid var(--border)', color = 'var(--text)'
            if (answered) {
              if (isAns)      { bg = '#d1fae5'; border = '1.5px solid #6ee7b7'; color = '#065f46' }
              else if (isSel) { bg = '#fee2e2'; border = '1.5px solid #fca5a5'; color = '#991b1b' }
            } else if (isSel) { bg = '#eff6ff'; border = '1.5px solid var(--accent)'; color = 'var(--accent)' }
            return (
              <button key={i} onClick={() => pick(i)} disabled={answered}
                style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px',
                  border, borderRadius: 'var(--radius-sm)', marginBottom: 8, cursor: answered ? 'default' : 'pointer',
                  fontSize: 13, textAlign: 'left', background: bg, color, transition: 'all 0.15s' }}>
                <span style={{ width: 24, height: 24, borderRadius: '50%', background: 'var(--bg3)', display: 'flex',
                  alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, flexShrink: 0 }}>
                  {String.fromCharCode(65 + i)}
                </span>
                {opt}
              </button>
            )
          })}

          {answered && (
            <div style={{ background: selected === q.ans ? '#d1fae5' : '#fee2e2',
              border: `1px solid ${selected === q.ans ? '#6ee7b7' : '#fca5a5'}`,
              borderRadius: 'var(--radius-sm)', padding: '11px 14px', fontSize: 13, lineHeight: 1.6, marginTop: 10,
              color: selected === q.ans ? '#065f46' : '#991b1b' }}>
              {selected === q.ans ? '✓ Correct! ' : '✗ Not quite. '}{q.exp}
              {q.source_hint && (
                <div style={{ marginTop: 5, fontSize: 11, opacity: 0.75, fontStyle: 'italic' }}>
                  From notes: "{q.source_hint}"
                </div>
              )}
            </div>
          )}

          {answered && (
            <button onClick={next} style={{ marginTop: 14, padding: '9px 20px', background: 'var(--accent)',
              color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
              {idx + 1 >= questions.length ? 'See Results' : 'Next →'}
            </button>
          )}
        </div>

        <button onClick={() => { setStarted(false); setQuestions([]) }}
          style={{ marginTop: 10, fontSize: 12, color: 'var(--text3)', background: 'none', border: 'none', cursor: 'pointer' }}>
          ← Back to settings
        </button>
      </div>
    </div>
  )
}

function Btn({ children, color, onClick }) {
  return (
    <button onClick={onClick} style={{ padding: '9px 18px', background: color, color: '#fff', border: 'none',
      borderRadius: 'var(--radius-sm)', fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
      {children}
    </button>
  )
}

function chipStyle(active) {
  return {
    fontSize: 12, padding: '5px 12px', borderRadius: 18, cursor: 'pointer',
    border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
    background: active ? 'var(--accent)' : 'var(--bg2)',
    color: active ? '#fff' : 'var(--text2)',
  }
}

function actionBtn(color) {
  return {
    fontSize: 11, padding: '4px 10px', background: color, color: '#fff',
    border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 700,
  }
}

const card      = { background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '1rem 1.25rem' }
const cardLabel = { fontSize: 12, fontWeight: 700, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10 }

const STATIC_FALLBACK = {
  default: [
    { q: "What does RAG stand for?", opts: ["Random Access Generation", "Retrieval-Augmented Generation", "Recursive Algorithm Graph", "Real-time AI Guidance"], ans: 1, exp: "RAG combines retrieval of relevant documents with AI generation for grounded, accurate answers.", topic: "RAG Systems" },
    { q: "Active learning is best described as:", opts: ["Watching lectures", "Memorising notes", "Engaging through practice and questions", "Reading textbooks"], ans: 2, exp: "Active learning involves engaging with material — solving problems, asking questions, and applying concepts.", topic: "Learning Methods" },
  ],
}
