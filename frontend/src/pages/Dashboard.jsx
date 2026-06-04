import { moduleSupportsProject } from '../lib/curriculum.js'

export default function Dashboard({ student, modules, progress, navigate, online, ragChunks }) {
  const avgPct = modules.reduce((s, m) => s + (progress[m.code]?.pct || 0), 0) / Math.max(modules.length, 1)
  const avgScore = modules.reduce((s, m) => {
    const sc = progress[m.code]?.scores || []
    return s + (sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : 0)
  }, 0) / Math.max(modules.length, 1)
  const examReady  = Math.round(avgPct * 0.5 + avgScore * 0.5)
  const essayCount = modules.reduce((s, m) => s + (progress[m.code]?.essays || []).length, 0)

  // Collect all weak topics across modules for adaptive panel
  const allWeakTopics = modules.flatMap(m =>
    Object.entries(progress[m.code]?.mastery || {})
      .filter(([, v]) => v === 'weak')
      .map(([topic]) => ({ topic, mod: m }))
  )
  const allStrongTopics = modules.flatMap(m =>
    Object.entries(progress[m.code]?.mastery || {})
      .filter(([, v]) => v === 'strong')
      .map(([topic]) => ({ topic, mod: m }))
  )

  // Recent quiz trend: last 3 scores across all modules (for adaptive message)
  const recentScores = modules.flatMap(m => progress[m.code]?.scores || []).slice(-5)
  const recentAvg = recentScores.length
    ? Math.round(recentScores.reduce((a, b) => a + b, 0) / recentScores.length)
    : null

  // Derive adaptive message
  let adaptiveMessage = null
  if (allWeakTopics.length >= 3) {
    adaptiveMessage = { type: 'warn', text: `You have ${allWeakTopics.length} weak topics. Focus on them before your next quiz — the AI Lecturer will simplify explanations for you.` }
  } else if (recentAvg !== null && recentAvg < 50) {
    adaptiveMessage = { type: 'warn', text: `Your recent quiz average is ${recentAvg}%. Don't worry — the AI will adapt to simplify upcoming lessons and quizzes.` }
  } else if (recentAvg !== null && recentAvg >= 75) {
    adaptiveMessage = { type: 'success', text: `Great work! Your recent average is ${recentAvg}%. Quizzes will get more challenging to keep you growing.` }
  } else if (allStrongTopics.length > 2) {
    adaptiveMessage = { type: 'info', text: `You've mastered ${allStrongTopics.length} topics. Keep it up and tackle the weaker ones next.` }
  }

  return (
    <div style={{ padding: '1.25rem' }}>
      {/* Welcome header */}
      <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)',
        padding: '1rem 1.25rem', marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 800 }}>Welcome back, {student.name}</h2>
          <p style={{ fontSize: 12, color: 'var(--text2)', marginTop: 3 }}>
            Year {student.year} · Semester {student.sem} · {student.degName}
          </p>
        </div>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: 34, fontWeight: 900, color: 'var(--accent2)', lineHeight: 1 }}>{examReady}%</div>
          <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>Exam Readiness</div>
        </div>
      </div>

      {/* Stats row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8, marginBottom: '1rem' }}>
        <Stat value={modules.length}             label="Semester Courses" color="var(--accent)" />
        <Stat value={`${Math.round(avgPct)}%`}   label="Average Progress"  color="var(--accent2)" />
        <Stat value={allWeakTopics.length}        label="Weak Topics"       color={allWeakTopics.length > 0 ? 'var(--warning)' : '#059669'} />
        <Stat value={essayCount}                  label="Essays Submitted"  color="var(--accent3)" />
      </div>

      {/* System alerts */}
      {!online && <Alert color="#dc2626" bg="#fee2e2" border="#fca5a5">
        Backend offline. AI responses and cloud progress saving are unavailable until reconnected.
      </Alert>}
      {ragChunks === 0 && online && <Alert color="#92400e" bg="#fef3c7" border="#fcd34d">
        Course library is empty. Ask an admin or lecturer to publish course materials before starting.
      </Alert>}
      {ragChunks > 0 && <Alert color="#5b21b6" bg="#ede9fe" border="#c4b5fd">
        Course library ready — {ragChunks} lecture chunks indexed for AI-powered lessons and quizzes.
      </Alert>}

      {/* Adaptive learning message */}
      {adaptiveMessage && (
        <Alert
          color={adaptiveMessage.type === 'warn' ? '#92400e' : adaptiveMessage.type === 'success' ? '#065f46' : '#1e40af'}
          bg={adaptiveMessage.type === 'warn' ? '#fef3c7' : adaptiveMessage.type === 'success' ? '#d1fae5' : '#eff6ff'}
          border={adaptiveMessage.type === 'warn' ? '#fcd34d' : adaptiveMessage.type === 'success' ? '#6ee7b7' : '#bfdbfe'}>
          🎯 <strong>Adaptive:</strong> {adaptiveMessage.text}
        </Alert>
      )}

      {/* ── Adaptive Priority Study Panel ── */}
      {allWeakTopics.length > 0 && (
        <>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '14px 0 8px' }}>
            Priority Study Areas
          </div>
          <div style={{ background: 'var(--bg)', border: '1.5px solid #fed7aa', borderRadius: 'var(--radius)', padding: '0.875rem 1rem', marginBottom: '1rem' }}>
            <div style={{ fontSize: 12, color: '#92400e', marginBottom: 10, lineHeight: 1.6 }}>
              These topics need your attention. Work through them to raise your exam readiness.
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {allWeakTopics.slice(0, 6).map(({ topic, mod: m }) => (
                <div key={`${m.code}-${topic}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 8 }}>
                  <div>
                    <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text)' }}>{topic}</span>
                    <span style={{ fontSize: 11, color: 'var(--text3)', marginLeft: 8 }}>{m.code}</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button onClick={() => navigate('lecturer', m)}
                      style={{ fontSize: 11, padding: '4px 10px', background: '#7c3aed', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 700 }}>
                      Study →
                    </button>
                    <button onClick={() => navigate('quiz', m)}
                      style={{ fontSize: 11, padding: '4px 10px', background: '#dc2626', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', fontWeight: 700 }}>
                      Quiz ↻
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Module cards */}
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)', textTransform: 'uppercase', letterSpacing: '0.05em', margin: '14px 0 10px' }}>
        This Semester's Courses
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(270px,1fr))', gap: 10 }}>
        {modules.map(m => {
          const p       = progress[m.code] || {}
          const scores  = p.scores || []
          const avg     = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0
          const mastery = p.mastery || {}
          const weak    = Object.values(mastery).filter(v => v === 'weak').length
          const strong  = Object.values(mastery).filter(v => v === 'strong').length
          const essays  = p.essays?.length || 0

          // Recent trend for this module
          const recentModScores = scores.slice(-3)
          const trend = recentModScores.length >= 2
            ? (recentModScores[recentModScores.length - 1] > recentModScores[0] ? '↑' : recentModScores[recentModScores.length - 1] < recentModScores[0] ? '↓' : '→')
            : null

          return (
            <div key={m.code} style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', letterSpacing: '0.05em' }}>{m.code}</div>
                  <div style={{ fontSize: 14, fontWeight: 800, marginTop: 2 }}>{m.name}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 18, fontWeight: 900, color: 'var(--accent)' }}>{p.pct || 0}%</div>
                  {trend && <div style={{ fontSize: 11, color: trend === '↑' ? '#059669' : trend === '↓' ? '#dc2626' : 'var(--text3)' }}>quiz {trend}</div>}
                </div>
              </div>

              <div style={{ height: 6, background: 'var(--bg3)', borderRadius: 4, overflow: 'hidden', margin: '12px 0 8px' }}>
                <div style={{ height: '100%', background: 'var(--accent)', borderRadius: 4, width: `${p.pct || 0}%` }} />
              </div>

              {/* Mastery chips */}
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 10 }}>
                {Object.entries(mastery).slice(0, 4).map(([t, v]) => (
                  <span key={t} style={{
                    fontSize: 10, padding: '2px 7px', borderRadius: 10,
                    background: v === 'strong' ? '#d1fae5' : v === 'weak' ? '#fee2e2' : 'var(--bg3)',
                    color: v === 'strong' ? '#065f46' : v === 'weak' ? '#991b1b' : 'var(--text3)',
                    border: `1px solid ${v === 'strong' ? '#6ee7b7' : v === 'weak' ? '#fca5a5' : 'var(--border)'}`,
                  }}>{t}</span>
                ))}
                {Object.keys(mastery).length > 4 && (
                  <span style={{ fontSize: 10, color: 'var(--text3)' }}>+{Object.keys(mastery).length - 4} more</span>
                )}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                <Badge>avg {avg}%</Badge>
                <Badge>{essays} essays</Badge>
                {strong > 0 && <Badge color="#065f46" bg="#d1fae5">{strong} strong</Badge>}
                {weak   > 0 && <Badge color="#991b1b" bg="#fee2e2">{weak} weak</Badge>}
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <MiniBtn onClick={() => navigate('lecturer', m)}>Lesson</MiniBtn>
                <MiniBtn onClick={() => navigate('quiz', m)}>Quiz</MiniBtn>
                <MiniBtn onClick={() => navigate('essays', m)}>Essay</MiniBtn>
                {moduleSupportsProject(m)
                  ? <MiniBtn onClick={() => navigate('projects', m)}>Project</MiniBtn>
                  : <Badge>No project</Badge>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

function Stat({ value, label, color }) {
  return (
    <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', padding: '0.875rem 1rem' }}>
      <div style={{ fontSize: 22, fontWeight: 900, color }}>{value}</div>
      <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>{label}</div>
    </div>
  )
}

function Alert({ children, color, bg, border }) {
  return (
    <div style={{ background: bg, border: `1px solid ${border}`, borderRadius: 'var(--radius-sm)', padding: '10px 14px', fontSize: 13, color, marginBottom: 10 }}>
      {children}
    </div>
  )
}

function Badge({ children, color = 'var(--text2)', bg = 'var(--bg3)' }) {
  return <span style={{ fontSize: 10, background: bg, color, padding: '2px 8px', borderRadius: 10 }}>{children}</span>
}

function MiniBtn({ children, onClick }) {
  return (
    <button onClick={onClick} style={{ fontSize: 11, padding: '5px 10px', background: 'var(--bg2)', color: 'var(--text2)',
      border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer', fontWeight: 700 }}>
      {children}
    </button>
  )
}
