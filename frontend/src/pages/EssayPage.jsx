import { useMemo, useState, useRef } from 'react'
import { submitEssay, gradeEssayStream } from '../lib/api.js'
import { awardXP, XP } from '../lib/gamification.js'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function scoreColor(n) {
  if (n >= 75) return { bg: '#d1fae5', color: '#065f46', border: '#6ee7b7' }
  if (n >= 50) return { bg: '#fef3c7', color: '#92400e', border: '#fcd34d' }
  return { bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' }
}

// Extract "TOTAL: 77/100" → 77
function parseTotal(text) {
  const m = text.match(/\*\*TOTAL:\s*(\d+)\/100\*\*/)
  return m ? parseInt(m[1], 10) : null
}

// Extract a section between "## HEADING" markers
function extractSection(text, heading) {
  const start = text.indexOf(`## ${heading}`)
  if (start === -1) return ''
  const from = start + heading.length + 4
  const next = text.indexOf('## ', from)
  return text.slice(from, next === -1 ? undefined : next).trim()
}

// Parse the individual criterion marks, e.g. "Content & Knowledge: 32/40"
function parseCriteria(text) {
  const lines = (extractSection(text, 'MARKS BREAKDOWN') || '').split('\n')
  return lines
    .map(l => {
      const m = l.match(/[-•]\s*(.+?):\s*(\d+)\/(\d+)\s*[—–-]\s*(.*)/)
      if (!m) return null
      return { label: m[1].trim(), score: parseInt(m[2]), max: parseInt(m[3]), note: m[4].trim() }
    })
    .filter(Boolean)
    .filter(c => c.label !== '**TOTAL')
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export default function EssayPage({ currentMod, modules, progress, updateProgress, student, online }) {
  const mod = currentMod || modules[0]
  const firstName = (student?.name || 'Student').split(' ')[0]

  const [topic, setTopic]     = useState(mod?.topics?.[0] || '')
  const [title, setTitle]     = useState('')
  const [response, setResponse] = useState('')
  const [score, setScore]     = useState('')
  const [saving, setSaving]   = useState(false)
  const [status, setStatus]   = useState('')

  // Streaming grading state
  const [grading, setGrading]     = useState(false)
  const [streamText, setStreamText] = useState('')   // raw accumulated stream
  const [gradeReady, setGradeReady] = useState(false)
  const streamRef = useRef('')

  const prompt = useMemo(() => {
    if (!mod) return ''
    const t = topic || mod.topics?.[0] || mod.name
    return `Discuss ${t} in ${mod.name}. Use clear definitions, explain why it matters, and include a relevant Zimbabwean business example.`
  }, [mod, topic])

  const handleTopicChange = (t) => { setTopic(t); setStreamText(''); setGradeReady(false) }
  const handleEssayChange = (v) => { setResponse(v); setStreamText(''); setGradeReady(false) }

  // ── Streaming grade ──────────────────────────────────────────────────────
  const gradeWithAI = async () => {
    if (response.trim().length < 40) { setStatus('Write more of your essay before grading.'); return }
    if (!online) { setStatus('Backend offline — AI grading requires the server.'); return }
    setGrading(true)
    setGradeReady(false)
    streamRef.current = ''
    setStreamText('')
    setStatus('')

    try {
      const body = await gradeEssayStream({
        essay_text: response.trim(),
        topic,
        module_code: mod.code,
      })
      const reader = body.getReader()
      const decoder = new TextDecoder()

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value, { stream: true })
        streamRef.current += chunk
        setStreamText(streamRef.current)
      }

      // Auto-fill score field from parsed total
      const total = parseTotal(streamRef.current)
      if (total !== null && score === '') setScore(String(total))
      setGradeReady(true)
      awardXP(student.id, XP.essay_ai_grade, 'essay_ai_grade')
    } catch (e) {
      setStatus(`AI grading failed: ${e.message}`)
    } finally {
      setGrading(false)
    }
  }

  // ── Submit essay ─────────────────────────────────────────────────────────
  const save = async () => {
    if (!mod || response.trim().length < 20) { setStatus('Write a fuller answer before submitting.'); return }
    setSaving(true)
    setStatus('')
    const numericScore = score === '' ? null : Number(score)
    const payload = {
      student_id: student.id,
      module_code: mod.code,
      topic,
      title: title.trim() || prompt,
      response: response.trim(),
      score: numericScore,
      feedback: numericScore == null ? 'Submitted for review.' : quickFeedback(numericScore),
    }
    try {
      let nextProgress
      if (online) {
        const saved = await submitEssay(payload)
        nextProgress = saved.progress
      } else {
        const previous = progress[mod.code] || {}
        const mastery = { ...(previous.mastery || {}) }
        if (numericScore != null)
          mastery[topic] = numericScore >= 75 ? 'strong' : numericScore >= 50 ? 'average' : 'weak'
        nextProgress = {
          ...previous,
          essays: [...(previous.essays || []), payload],
          scores: numericScore == null ? (previous.scores || []) : [...(previous.scores || []), numericScore],
          mastery,
          pct: Math.min(100, (previous.pct || 0) + (numericScore == null ? 4 : 10)),
        }
      }
      updateProgress(mod.code, nextProgress)
      awardXP(student.id, XP.essay_submit, 'essay_submit')
      setResponse('')
      setScore('')
      setTitle('')
      setStreamText('')
      setGradeReady(false)
      setStatus('✅ Essay saved. Course progress updated.')
    } catch (e) {
      setStatus(`Could not save essay: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  if (!mod) return <div style={{ padding: '1.25rem', color: 'var(--text2)' }}>No course selected.</div>

  const essays    = progress[mod.code]?.essays || []
  const total     = streamText ? parseTotal(streamText) : null
  const criteria  = streamText ? parseCriteria(streamText) : []
  const sc        = total !== null ? scoreColor(total) : null

  return (
    <div style={{ padding: '1.25rem', maxWidth: 820, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        ✍️ Written Work — {mod.code}: {mod.name}
      </div>

      {/* Topic selector */}
      <div style={card}>
        <div style={cardLabel}>Select Topic</div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {mod.topics.map(t => (
            <button key={t} onClick={() => handleTopicChange(t)} style={{
              fontSize: 12, padding: '5px 12px', borderRadius: 18,
              border: `1px solid ${topic === t ? 'var(--accent)' : 'var(--border)'}`,
              background: topic === t ? 'var(--accent)' : 'var(--bg2)',
              color: topic === t ? '#fff' : 'var(--text2)', cursor: 'pointer',
            }}>{t}</button>
          ))}
        </div>
      </div>

      {/* Essay form */}
      <div style={card}>
        <div style={cardLabel}>Essay Prompt</div>
        <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', fontSize: 13, lineHeight: 1.6, marginBottom: 12, color: 'var(--text2)' }}>
          {prompt}
        </div>

        <label style={labelStyle}>Title <span style={{ fontWeight: 400, color: 'var(--text3)' }}>(optional)</span></label>
        <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Your essay title" style={inputStyle} />

        <label style={labelStyle}>Your Essay</label>
        <textarea value={response} onChange={e => handleEssayChange(e.target.value)}
          placeholder={`Write your essay on "${topic}" here…`}
          style={{ ...inputStyle, minHeight: 200, resize: 'vertical', lineHeight: 1.7 }} />
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>
          {response.trim().split(/\s+/).filter(Boolean).length} words
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
          <button onClick={gradeWithAI} disabled={grading || response.trim().length < 40 || !online}
            style={{ padding: '9px 16px', background: grading ? 'var(--bg2)' : '#7c3aed', color: grading ? 'var(--text2)' : '#fff',
              border: '1px solid #7c3aed', borderRadius: 'var(--radius-sm)', fontSize: 13, fontWeight: 700,
              cursor: 'pointer', opacity: response.trim().length < 40 || !online ? 0.5 : 1 }}>
            {grading ? '⏳ Marking…' : '🤖 Mark with AI'}
          </button>

          <label style={labelStyle2}>Score</label>
          <input value={score} onChange={e => setScore(e.target.value)} type="number" min="0" max="100"
            placeholder="0–100" style={{ ...inputStyle, width: 90, display: 'inline-block' }} />

          <button onClick={save} disabled={saving}
            style={{ padding: '9px 16px', background: 'var(--accent)', color: '#fff', border: 'none',
              borderRadius: 'var(--radius-sm)', fontSize: 13, fontWeight: 700, cursor: 'pointer',
              opacity: saving ? 0.6 : 1, marginLeft: 'auto' }}>
            {saving ? 'Saving…' : '📤 Submit Essay'}
          </button>
        </div>
        {status && (
          <div style={{ marginTop: 10, fontSize: 13, color: status.startsWith('✅') ? '#065f46' : status.startsWith('Could') ? 'var(--danger)' : 'var(--text2)' }}>
            {status}
          </div>
        )}
      </div>

      {/* ── Live Marking Panel ── */}
      {(grading || streamText) && (
        <div style={{ border: '1.5px solid #c4b5fd', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
          {/* Header */}
          <div style={{ background: '#7c3aed', padding: '12px 20px', display: 'flex', alignItems: 'center', gap: 14 }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#fff', letterSpacing: '0.04em' }}>
              {grading ? '⏳ Marking in progress…' : `🤖 AI Mark — ${firstName}'s Essay`}
            </span>
            {total !== null && (
              <span style={{ fontSize: 22, fontWeight: 900, color: '#fff', marginLeft: 'auto' }}>
                {total}<span style={{ fontSize: 13, fontWeight: 400 }}>/100</span>
              </span>
            )}
          </div>

          <div style={{ padding: '1.25rem', background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 14 }}>

            {/* Rubric criterion bars — appear as marks stream in */}
            {criteria.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 2 }}>Marks Breakdown</div>
                {criteria.map(c => {
                  const pct = Math.round((c.score / c.max) * 100)
                  const col = pct >= 75 ? '#059669' : pct >= 50 ? '#d97706' : '#dc2626'
                  return (
                    <div key={c.label}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 3 }}>
                        <span style={{ fontWeight: 600, color: 'var(--text)' }}>{c.label}</span>
                        <span style={{ fontWeight: 700, color: col }}>{c.score}/{c.max}</span>
                      </div>
                      <div style={{ height: 6, background: 'var(--bg3)', borderRadius: 4, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${pct}%`, background: col, borderRadius: 4, transition: 'width 0.4s ease' }} />
                      </div>
                      {c.note && <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{c.note}</div>}
                    </div>
                  )
                })}
              </div>
            )}

            {/* Total score bar */}
            {total !== null && sc && (
              <div style={{ background: sc.bg, border: `1px solid ${sc.border}`, borderRadius: 10, padding: '12px 16px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: sc.color }}>
                    {total >= 75 ? 'Distinction' : total >= 60 ? 'Merit' : total >= 50 ? 'Pass' : 'Fail'}
                  </span>
                  <span style={{ fontSize: 20, fontWeight: 900, color: sc.color }}>{total}/100</span>
                </div>
                <div style={{ height: 8, background: 'rgba(0,0,0,0.08)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${total}%`, background: sc.color, borderRadius: 4, transition: 'width 0.6s ease' }} />
                </div>
              </div>
            )}

            {/* Verdict */}
            {gradeReady && extractSection(streamText, 'OVERALL VERDICT') && (
              <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text)', fontStyle: 'italic', borderLeft: '3px solid #7c3aed', paddingLeft: 12 }}>
                {extractSection(streamText, 'OVERALL VERDICT')}
              </div>
            )}

            {/* Strengths + Needs Improvement */}
            {gradeReady && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#065f46', marginBottom: 8, letterSpacing: '0.04em' }}>✅ STRENGTHS</div>
                  <div style={{ fontSize: 13, lineHeight: 1.7, color: '#065f46', whiteSpace: 'pre-wrap' }}>
                    {extractSection(streamText, 'STRENGTHS')}
                  </div>
                </div>
                <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 10, padding: '12px 14px' }}>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#92400e', marginBottom: 8, letterSpacing: '0.04em' }}>📝 NEEDS IMPROVEMENT</div>
                  <div style={{ fontSize: 13, lineHeight: 1.7, color: '#92400e', whiteSpace: 'pre-wrap' }}>
                    {extractSection(streamText, 'NEEDS IMPROVEMENT')}
                  </div>
                </div>
              </div>
            )}

            {/* Examiner recommendation */}
            {gradeReady && extractSection(streamText, 'EXAMINER RECOMMENDATION') && (
              <div style={{ background: '#ede9fe', border: '1px solid #c4b5fd', borderRadius: 10, padding: '12px 14px' }}>
                <div style={{ fontSize: 11, fontWeight: 800, color: '#5b21b6', marginBottom: 6, letterSpacing: '0.04em' }}>🎯 EXAMINER RECOMMENDATION</div>
                <div style={{ fontSize: 13, lineHeight: 1.7, color: '#5b21b6', whiteSpace: 'pre-wrap' }}>
                  {extractSection(streamText, 'EXAMINER RECOMMENDATION')}
                </div>
              </div>
            )}

            {/* Stream still in progress — show raw tail */}
            {grading && (
              <div style={{ fontSize: 12, color: 'var(--text3)', fontFamily: 'monospace', whiteSpace: 'pre-wrap', maxHeight: 120, overflow: 'hidden', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                {streamText.slice(-400)}
                <span style={{ opacity: 0.5, animation: 'blink 1s step-end infinite' }}>▌</span>
              </div>
            )}

            {gradeReady && total !== null && (
              <button onClick={() => { setScore(String(total)); setStatus('AI score applied — review then submit.') }}
                style={{ alignSelf: 'flex-start', padding: '7px 14px', background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                Use AI Score ({total}%) →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Submitted essays */}
      <div style={card}>
        <div style={cardLabel}>Submitted Written Work</div>
        {essays.length === 0
          ? <div style={{ fontSize: 13, color: 'var(--text2)' }}>No essays submitted yet.</div>
          : essays.slice().reverse().map((e, i) => (
            <div key={`${e.title}-${i}`} style={{ padding: '9px 0', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{e.title}</div>
                <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>{e.topic}</div>
              </div>
              {e.score != null
                ? <span style={{ fontSize: 13, fontWeight: 700, color: e.score >= 75 ? '#059669' : e.score >= 50 ? '#d97706' : '#dc2626' }}>{e.score}%</span>
                : <span style={{ fontSize: 11, color: 'var(--text3)' }}>awaiting mark</span>
              }
            </div>
          ))
        }
      </div>
    </div>
  )
}

function quickFeedback(score) {
  if (score >= 75) return 'Strong answer. Keep using clear examples and course language.'
  if (score >= 50) return 'Good attempt. Improve structure, examples, and depth.'
  return 'Needs revision. Revisit the topic and strengthen definitions, examples, and argument flow.'
}

const card       = { background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '1rem 1.25rem' }
const cardLabel  = { fontSize: 12, fontWeight: 700, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.04em', marginBottom: 10 }
const labelStyle  = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text2)', margin: '10px 0 6px' }
const labelStyle2 = { fontSize: 12, fontWeight: 700, color: 'var(--text2)' }
const inputStyle  = { width: '100%', padding: '9px 12px', border: '1.5px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', outline: 'none' }
