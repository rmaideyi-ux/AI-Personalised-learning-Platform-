import { useState, useEffect, useRef } from 'react'
import { getProjects, projectFeedbackStream } from '../lib/api.js'
import { moduleSupportsProject } from '../lib/curriculum.js'

// Extract a section between "## HEADING" markers
function extractSection(text, heading) {
  const start = text.indexOf(`## ${heading}`)
  if (start === -1) return ''
  const from = start + heading.length + 4
  const next = text.indexOf('## ', from)
  return text.slice(from, next === -1 ? undefined : next).trim()
}

// Parse "## MILESTONE MARK\n[score]/[max]" → number
function parseMilestoneScore(text) {
  const m = text.match(/##\s*MILESTONE MARK\s*\n\s*(\d+)\/(\d+)/)
  return m ? { score: parseInt(m[1]), max: parseInt(m[2]) } : null
}

function scoreColor(pct) {
  if (pct >= 75) return { color: '#059669', bg: '#d1fae5', border: '#6ee7b7' }
  if (pct >= 50) return { color: '#d97706', bg: '#fef3c7', border: '#fcd34d' }
  return { color: '#dc2626', bg: '#fee2e2', border: '#fca5a5' }
}

export default function ProjectPage({ currentMod, modules, student, online }) {
  const mod = currentMod || modules[0]

  const [projects, setProjects]       = useState([])
  const [loading, setLoading]         = useState(true)
  const [activeProject, setActiveProject] = useState(null)
  const [activeMilestone, setActiveMilestone] = useState(null)

  // Submission state per milestone (keyed by milestone id)
  const [submissions, setSubmissions] = useState({})
  const [feedback, setFeedback]       = useState({})   // milestoneId → raw streamed text
  const [streaming, setStreaming]     = useState(null)  // milestoneId being streamed
  const streamRefs = useRef({})

  useEffect(() => {
    if (!mod) return
    if (!moduleSupportsProject(mod)) {
      setProjects([])
      setActiveProject(null)
      setActiveMilestone(null)
      setLoading(false)
      return
    }
    setLoading(true)
    setActiveProject(null)
    setActiveMilestone(null)
    getProjects(mod.code)
      .then(data => {
        setProjects(data.projects || [])
        if (data.projects?.length) setActiveProject(data.projects[0])
      })
      .catch(() => setProjects([]))
      .finally(() => setLoading(false))
  }, [mod?.code])

  const submitMilestone = async (project, milestone) => {
    const text = submissions[milestone.id] || ''
    if (text.trim().length < 50) return
    if (!online) return

    setStreaming(milestone.id)
    streamRefs.current[milestone.id] = ''
    setFeedback(prev => ({ ...prev, [milestone.id]: '' }))

    try {
      const body = await projectFeedbackStream({
        module_code: mod.code,
        project_id: project.id,
        milestone_id: milestone.id,
        submission: text.trim(),
        student_id: student?.id || 'student',
      })
      const reader = body.getReader()
      const decoder = new TextDecoder()
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        const chunk = decoder.decode(value, { stream: true })
        streamRefs.current[milestone.id] += chunk
        setFeedback(prev => ({ ...prev, [milestone.id]: streamRefs.current[milestone.id] }))
      }
    } catch (e) {
      setFeedback(prev => ({ ...prev, [milestone.id]: `Error: ${e.message}` }))
    } finally {
      setStreaming(null)
    }
  }

  if (!mod) return <div style={{ padding: '1.25rem', color: 'var(--text2)' }}>No course selected.</div>
  if (!moduleSupportsProject(mod)) {
    return (
      <div style={{ padding: '1.25rem', maxWidth: 760 }}>
        <div style={card}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
            Projects not required for this course
          </div>
          <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--text)', marginBottom: 8 }}>
            {mod.code}: {mod.name}
          </div>
          <p style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text2)', margin: 0 }}>
            This module is assessed better through topic lessons, end-of-topic knowledge checks, quizzes, essays, and the end-of-module mock exam. Project work is shown only for practical modules such as programming, software engineering, databases, networking, AI, and cybersecurity.
          </p>
        </div>
      </div>
    )
  }
  if (loading) return <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text2)' }}>Loading projects…</div>
  if (!projects.length) return <div style={{ padding: '1.25rem', color: 'var(--text2)' }}>No project brief has been published yet for {mod.code}.</div>

  return (
    <div style={{ padding: '1.25rem', maxWidth: 860, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
        🏗️ Project-Based Learning — {mod.code}: {mod.name}
      </div>

      {/* Project tabs */}
      {projects.length > 1 && (
        <div style={{ display: 'flex', gap: 6 }}>
          {projects.map(p => (
            <button key={p.id} onClick={() => { setActiveProject(p); setActiveMilestone(null) }}
              style={{ padding: '6px 14px', borderRadius: 18, fontSize: 12, fontWeight: 600, cursor: 'pointer',
                border: `1px solid ${activeProject?.id === p.id ? 'var(--accent)' : 'var(--border)'}`,
                background: activeProject?.id === p.id ? 'var(--accent)' : 'var(--bg2)',
                color: activeProject?.id === p.id ? '#fff' : 'var(--text2)' }}>
              {p.title}
            </button>
          ))}
        </div>
      )}

      {activeProject && (
        <>
          {/* Project brief */}
          <div style={card}>
            <div style={{ fontSize: 17, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>
              {activeProject.title}
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text2)', marginBottom: 12 }}>
              {activeProject.description}
            </div>
            <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
              Learning Objectives
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {activeProject.objectives.map((o, i) => (
                <li key={i} style={{ fontSize: 13, color: 'var(--text2)', lineHeight: 1.6 }}>{o}</li>
              ))}
            </ul>
          </div>

          {/* Milestones */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {activeProject.milestones.map((m, mIdx) => {
              const fb = feedback[m.id] || ''
              const isStreaming = streaming === m.id
              const parsed = fb ? parseMilestoneScore(fb) : null
              const pct = parsed ? Math.round((parsed.score / parsed.max) * 100) : null
              const sc = pct !== null ? scoreColor(pct) : null
              const isOpen = activeMilestone === m.id

              return (
                <div key={m.id} style={{ border: `1.5px solid ${isOpen ? 'var(--accent)' : 'var(--border)'}`, borderRadius: 'var(--radius)', overflow: 'hidden' }}>
                  {/* Milestone header */}
                  <button onClick={() => setActiveMilestone(isOpen ? null : m.id)}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
                      background: isOpen ? '#eff6ff' : 'var(--bg)', border: 'none', cursor: 'pointer', textAlign: 'left' }}>
                    <span style={{ width: 28, height: 28, borderRadius: '50%', background: isOpen ? 'var(--accent)' : 'var(--bg3)',
                      color: isOpen ? '#fff' : 'var(--text3)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
                      {mIdx + 1}
                    </span>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: isOpen ? 'var(--accent)' : 'var(--text)' }}>
                        {m.title}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 2 }}>{m.marks} marks</div>
                    </div>
                    {parsed && sc && (
                      <span style={{ fontSize: 13, fontWeight: 700, color: sc.color, background: sc.bg,
                        border: `1px solid ${sc.border}`, borderRadius: 8, padding: '3px 10px' }}>
                        {parsed.score}/{parsed.max}
                      </span>
                    )}
                    {fb && !parsed && (
                      <span style={{ fontSize: 11, color: '#059669' }}>Feedback received</span>
                    )}
                    <span style={{ fontSize: 12, color: 'var(--text3)' }}>{isOpen ? '▲' : '▼'}</span>
                  </button>

                  {/* Milestone body */}
                  {isOpen && (
                    <div style={{ padding: '14px 16px', background: 'var(--bg)', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 14 }}>
                      {/* Task description */}
                      <div style={{ fontSize: 13, lineHeight: 1.7, color: 'var(--text2)', background: 'var(--bg2)',
                        border: '1px solid var(--border)', borderRadius: 8, padding: '10px 14px' }}>
                        <strong>Task:</strong> {m.description}
                      </div>

                      {/* Submission area */}
                      <div>
                        <label style={labelStyle}>Your Submission</label>
                        <textarea
                          value={submissions[m.id] || ''}
                          onChange={e => setSubmissions(prev => ({ ...prev, [m.id]: e.target.value }))}
                          placeholder={`Write your milestone ${mIdx + 1} submission here. Be specific and reference ${mod.code} concepts…`}
                          style={{ ...inputStyle, minHeight: 150, resize: 'vertical', lineHeight: 1.7 }}
                        />
                        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 3 }}>
                          {(submissions[m.id] || '').trim().split(/\s+/).filter(Boolean).length} words
                        </div>
                      </div>

                      <button
                        onClick={() => submitMilestone(activeProject, m)}
                        disabled={isStreaming || (submissions[m.id] || '').trim().length < 50 || !online}
                        style={{ alignSelf: 'flex-start', padding: '9px 18px',
                          background: isStreaming ? 'var(--bg2)' : '#7c3aed',
                          color: isStreaming ? 'var(--text2)' : '#fff',
                          border: '1px solid #7c3aed', borderRadius: 'var(--radius-sm)', fontSize: 13, fontWeight: 700,
                          cursor: 'pointer', opacity: (submissions[m.id] || '').trim().length < 50 || !online ? 0.5 : 1 }}>
                        {isStreaming ? '⏳ Getting feedback…' : '🤖 Get AI Supervisor Feedback'}
                      </button>

                      {!online && (
                        <div style={{ fontSize: 12, color: '#92400e', background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 8, padding: '7px 12px' }}>
                          Offline — AI feedback requires server connection
                        </div>
                      )}

                      {/* Feedback panel */}
                      {(isStreaming || fb) && (
                        <div style={{ border: '1.5px solid #c4b5fd', borderRadius: 'var(--radius)', overflow: 'hidden' }}>
                          <div style={{ background: '#7c3aed', padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 10 }}>
                            <span style={{ fontSize: 13, fontWeight: 800, color: '#fff' }}>
                              {isStreaming ? '⏳ Supervisor is reviewing…' : '🎓 Supervisor Feedback'}
                            </span>
                            {parsed && sc && (
                              <span style={{ fontSize: 18, fontWeight: 900, color: '#fff', marginLeft: 'auto' }}>
                                {parsed.score}<span style={{ fontSize: 12, fontWeight: 400 }}>/{parsed.max}</span>
                              </span>
                            )}
                          </div>

                          <div style={{ padding: '14px 16px', background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                            {/* Score bar */}
                            {parsed && sc && (
                              <div style={{ background: sc.bg, border: `1px solid ${sc.border}`, borderRadius: 8, padding: '10px 14px' }}>
                                <div style={{ height: 6, background: 'rgba(0,0,0,0.08)', borderRadius: 4, overflow: 'hidden', marginBottom: 4 }}>
                                  <div style={{ height: '100%', width: `${pct}%`, background: sc.color, borderRadius: 4, transition: 'width 0.5s ease' }} />
                                </div>
                                <div style={{ fontSize: 12, fontWeight: 700, color: sc.color }}>{parsed.score}/{parsed.max} marks</div>
                              </div>
                            )}

                            {/* Well done */}
                            {extractSection(fb, 'WHAT YOU DID WELL') && (
                              <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 14px' }}>
                                <div style={{ fontSize: 11, fontWeight: 800, color: '#065f46', marginBottom: 6 }}>✅ WHAT YOU DID WELL</div>
                                <div style={{ fontSize: 13, lineHeight: 1.7, color: '#065f46', whiteSpace: 'pre-wrap' }}>
                                  {extractSection(fb, 'WHAT YOU DID WELL')}
                                </div>
                              </div>
                            )}

                            {/* Gaps */}
                            {extractSection(fb, 'GAPS & HOW TO FIX THEM') && (
                              <div style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8, padding: '10px 14px' }}>
                                <div style={{ fontSize: 11, fontWeight: 800, color: '#92400e', marginBottom: 6 }}>📝 GAPS & HOW TO FIX THEM</div>
                                <div style={{ fontSize: 13, lineHeight: 1.7, color: '#92400e', whiteSpace: 'pre-wrap' }}>
                                  {extractSection(fb, 'GAPS & HOW TO FIX THEM')}
                                </div>
                              </div>
                            )}

                            {/* Next milestone */}
                            {extractSection(fb, 'NEXT MILESTONE ADVICE') && (
                              <div style={{ background: '#ede9fe', border: '1px solid #c4b5fd', borderRadius: 8, padding: '10px 14px' }}>
                                <div style={{ fontSize: 11, fontWeight: 800, color: '#5b21b6', marginBottom: 6 }}>🚀 NEXT MILESTONE</div>
                                <div style={{ fontSize: 13, lineHeight: 1.7, color: '#5b21b6', whiteSpace: 'pre-wrap' }}>
                                  {extractSection(fb, 'NEXT MILESTONE ADVICE')}
                                </div>
                              </div>
                            )}

                            {/* Supervisor note */}
                            {extractSection(fb, 'SUPERVISOR NOTE') && (
                              <div style={{ fontSize: 13, fontStyle: 'italic', color: 'var(--text2)', borderLeft: '3px solid #7c3aed', paddingLeft: 12 }}>
                                {extractSection(fb, 'SUPERVISOR NOTE')}
                              </div>
                            )}

                            {/* Live tail while streaming */}
                            {isStreaming && (
                              <div style={{ fontSize: 12, color: 'var(--text3)', fontFamily: 'monospace', whiteSpace: 'pre-wrap', maxHeight: 100, overflow: 'hidden', borderTop: '1px solid var(--border)', paddingTop: 8 }}>
                                {fb.slice(-300)}
                                <span style={{ opacity: 0.5 }}>▌</span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}

const card      = { background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '1.25rem' }
const labelStyle = { display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--text2)', margin: '0 0 6px' }
const inputStyle = { width: '100%', padding: '9px 12px', border: '1.5px solid var(--border)', borderRadius: 'var(--radius-sm)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13, fontFamily: 'inherit', outline: 'none' }
