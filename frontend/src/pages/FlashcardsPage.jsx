import { useCallback, useEffect, useState } from 'react'
import { sendChat } from '../lib/api.js'
import { awardXP, XP } from '../lib/gamification.js'

// ── Spaced-repetition buckets ─────────────────────────────────────────────────
// 0 = Learning (show every session)
// 1 = Review   (show every other session, after getting wrong once)
// 2 = Mastered (not shown until "Review All")

const DECK_KEY = (sid, mc, t) => `buse_cards_${sid}_${mc}_${t.slice(0, 40)}`

function loadDeck(studentId, moduleCode, topic) {
  try { return JSON.parse(localStorage.getItem(DECK_KEY(studentId, moduleCode, topic))) || [] }
  catch { return [] }
}

function saveDeck(studentId, moduleCode, topic, deck) {
  localStorage.setItem(DECK_KEY(studentId, moduleCode, topic), JSON.stringify(deck))
}

function buildStudyQueue(deck) {
  const learning = deck.filter(c => c.bucket === 0)
  const review   = deck.filter(c => c.bucket === 1)
  return shuffle([...learning, ...review])
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function parseCards(text) {
  const cards = []
  const termRx   = /TERM:\s*(.*)/g
  const defRx    = /DEFINITION:\s*([\s\S]*?)(?=TERM:|$)/g
  const terms    = [...text.matchAll(termRx)].map(m => m[1].trim())
  const defText  = text
  let lastIdx = 0
  for (let i = 0; i < terms.length; i++) {
    const tIdx = defText.indexOf('TERM:', lastIdx)
    const dIdx = defText.indexOf('DEFINITION:', tIdx)
    if (dIdx === -1) break
    const dStart = dIdx + 'DEFINITION:'.length
    const nextT  = defText.indexOf('TERM:', dStart)
    const dEnd   = nextT === -1 ? defText.length : nextT
    const def    = defText.slice(dStart, dEnd).trim()
    if (terms[i] && def) cards.push({ id: crypto.randomUUID(), front: terms[i], back: def, bucket: 0 })
    lastIdx = dEnd
  }
  return cards
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function FlashcardsPage({ currentMod, modules, student, online, currentTopic }) {
  const mod       = currentMod || modules[0]
  const firstName = (student?.name || 'Student').split(' ')[0]

  const [topic, setTopic]       = useState(currentTopic || mod?.topics?.[0] || '')
  const [deck, setDeck]         = useState([])
  const [queue, setQueue]       = useState([])
  const [qIdx, setQIdx]         = useState(0)
  const [flipped, setFlipped]   = useState(false)
  const [mode, setMode]         = useState('idle')   // idle | generating | studying | done
  const [reviewAll, setReviewAll] = useState(false)
  const [sessionCorrect, setSessionCorrect] = useState(0)
  const [sessionTotal, setSessionTotal]     = useState(0)
  const [error, setError]                   = useState('')

  // Load deck from localStorage when topic changes
  useEffect(() => {
    if (!mod || !topic) return
    const saved = loadDeck(student.id, mod.code, topic)
    setDeck(saved)
    setMode('idle')
    setQueue([])
    setQIdx(0)
    setFlipped(false)
    setReviewAll(false)
    setError('')
  }, [mod?.code, topic])

  const chooseTopic = (t) => {
    setTopic(t)
  }

  const persistDeck = useCallback((newDeck) => {
    setDeck(newDeck)
    saveDeck(student.id, mod.code, topic, newDeck)
  }, [student.id, mod?.code, topic])

  // Generate flashcards via AI
  const generateCards = async () => {
    if (!online) { setError('Backend offline — connect to the server to generate flashcards.'); return }
    setMode('generating')
    setError('')
    try {
      const result = await sendChat({
        message: `Generate exactly 10 flashcards for the topic "${topic}" in ${mod.name} (${mod.code}).

For EACH flashcard use EXACTLY this format:
TERM: [key term, concept, or question]
DEFINITION: [clear 1-2 sentence explanation. If helpful, include a brief Zimbabwean or African example.]

Generate all 10 cards. Cover the most important terms, definitions, and distinctions a student must know.`,
        module_code: mod.code,
        topic,
        chat_history: [],
        student_context: null,
      })
      const cards = parseCards(result.answer)
      if (!cards.length) throw new Error('Could not parse flashcards from the AI response. Try regenerating.')
      persistDeck(cards)
      setMode('idle')
    } catch (e) {
      setMode('idle')
      setError(`Failed to generate flashcards: ${e.message}`)
    }
  }

  // Start a study session
  const startStudy = (all = false) => {
    setReviewAll(all)
    const q = all ? shuffle(deck) : buildStudyQueue(deck)
    if (!q.length) { setError('No cards to study — generate flashcards first.'); return }
    setQueue(q)
    setQIdx(0)
    setFlipped(false)
    setSessionCorrect(0)
    setSessionTotal(0)
    setMode('studying')
  }

  const respond = (rating) => {
    // rating: 'know' | 'almost' | 'unsure'
    const card = queue[qIdx]
    const newDeck = deck.map(c => {
      if (c.id !== card.id) return c
      return {
        ...c,
        bucket: rating === 'know' ? 2 : rating === 'almost' ? 1 : 0,
      }
    })
    persistDeck(newDeck)
    if (rating === 'know') setSessionCorrect(n => n + 1)
    setSessionTotal(n => n + 1)
    setFlipped(false)

    const next = qIdx + 1
    if (next >= queue.length) {
      // Session done
      awardXP(student.id, XP.flashcard_session, 'flashcard_session')
      setMode('done')
    } else {
      setQIdx(next)
    }
  }

  const resetDeck = () => {
    const reset = deck.map(c => ({ ...c, bucket: 0 }))
    persistDeck(reset)
    setMode('idle')
  }

  if (!mod) return <div style={{ padding: '1.25rem', color: 'var(--text2)' }}>No course selected.</div>

  const mastered  = deck.filter(c => c.bucket === 2).length
  const reviewing = deck.filter(c => c.bucket === 1).length
  const learning  = deck.filter(c => c.bucket === 0).length
  const curCard   = queue[qIdx]

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', height: '100%' }}>

      {/* ── Sidebar ── */}
      <aside style={{ background: 'var(--bg)', borderRight: '1px solid var(--border)', padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Flashcards</div>
        <div style={{ fontSize: 15, fontWeight: 800, marginTop: 3 }}>{mod.code}</div>
        <div style={{ fontSize: 12, color: 'var(--text2)', lineHeight: 1.4 }}>{mod.name}</div>

        <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text3)', letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: 16, marginBottom: 6 }}>Topics</div>
        {mod.topics.map(t => {
          const tDeck = loadDeck(student.id, mod.code, t)
          const tm    = tDeck.filter(c => c.bucket === 2).length
          return (
            <button key={t} onClick={() => chooseTopic(t)} style={{
              width: '100%', textAlign: 'left',
              border: `1px solid ${t === topic ? 'var(--accent)' : 'var(--border)'}`,
              background: t === topic ? '#eff6ff' : 'var(--bg2)',
              color: t === topic ? 'var(--accent)' : 'var(--text)',
              borderRadius: 'var(--radius-sm)', padding: '7px 9px', marginBottom: 5, cursor: 'pointer',
            }}>
              <div style={{ fontSize: 12, fontWeight: 700 }}>{t}</div>
              {tDeck.length > 0 && (
                <div style={{ fontSize: 10, color: 'var(--text3)', marginTop: 1 }}>{tm}/{tDeck.length} mastered</div>
              )}
            </button>
          )
        })}
      </aside>

      {/* ── Main ── */}
      <section style={{ display: 'flex', flexDirection: 'column', minWidth: 0, overflowY: 'auto', background: 'var(--bg3)' }}>

        {/* Header */}
        <div style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)', padding: '10px 1.25rem', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 800 }}>🃏 {topic}</div>
            <div style={{ fontSize: 11, color: 'var(--text2)' }}>
              {deck.length} cards · {mastered} mastered · {reviewing} review · {learning} learning
            </div>
          </div>
          {deck.length === 0
            ? <button onClick={generateCards} disabled={mode === 'generating' || !online} style={primaryBtn}>
                {mode === 'generating' ? '⏳ Generating...' : '✨ Generate Flashcards'}
              </button>
            : <>
                <button onClick={generateCards} disabled={mode === 'generating' || !online || mode === 'studying'} style={secondaryBtn}>↺ Regenerate</button>
                {mode !== 'studying' && (
                  <>
                    <button onClick={() => startStudy(false)} disabled={learning + reviewing === 0} style={{ ...primaryBtn, opacity: learning + reviewing === 0 ? 0.45 : 1 }}>
                      ▶ Study ({learning + reviewing} cards)
                    </button>
                    <button onClick={() => startStudy(true)} style={secondaryBtn}>📋 Review All</button>
                  </>
                )}
              </>
          }
        </div>

        {error && (
          <div style={{ background: '#fee2e2', borderBottom: '1px solid #fca5a5', padding: '10px 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <span style={{ fontSize: 13, color: '#991b1b' }}>⚠️ {error}</span>
            <button onClick={() => setError('')} style={{ fontSize: 11, padding: '3px 10px', background: 'transparent', border: '1px solid #fca5a5', borderRadius: 6, color: '#991b1b', cursor: 'pointer' }}>✕</button>
          </div>
        )}

        <div style={{ flex: 1, padding: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 20 }}>

          {/* IDLE — no deck */}
          {mode === 'idle' && deck.length === 0 && (
            <div style={{ textAlign: 'center', marginTop: 60, color: 'var(--text2)' }}>
              <div style={{ fontSize: 56, marginBottom: 16 }}>🃏</div>
              <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 8 }}>No flashcards yet</div>
              <div style={{ fontSize: 14, marginBottom: 20 }}>Generate AI flashcards for <strong>{topic}</strong></div>
              <button onClick={generateCards} disabled={!online} style={primaryBtn}>
                ✨ Generate Flashcards
              </button>
            </div>
          )}

          {/* GENERATING */}
          {mode === 'generating' && (
            <div style={{ textAlign: 'center', marginTop: 60, color: 'var(--text2)' }}>
              <div style={{ fontSize: 48, marginBottom: 16, animation: 'bounce 1s ease-in-out infinite' }}>🃏</div>
              <div style={{ fontSize: 15 }}>Creating flashcards for <strong>{firstName}</strong>...</div>
            </div>
          )}

          {/* IDLE — deck exists */}
          {mode === 'idle' && deck.length > 0 && (
            <div style={{ width: '100%', maxWidth: 560 }}>
              {/* Progress summary */}
              <div style={{ background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 'var(--radius)', padding: '1.25rem', marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 12 }}>📊 {topic} — Deck Progress</div>
                <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
                  <Bucket color="#fee2e2" textColor="#991b1b" label="Learning" count={learning} />
                  <Bucket color="#fef3c7" textColor="#92400e" label="Review"   count={reviewing} />
                  <Bucket color="#d1fae5" textColor="#065f46" label="Mastered" count={mastered} />
                </div>
                <div style={{ height: 8, background: 'var(--bg3)', borderRadius: 4, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${deck.length ? (mastered / deck.length) * 100 : 0}%`, background: '#059669', borderRadius: 4, transition: 'width 0.5s' }} />
                </div>
                <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 5 }}>{mastered}/{deck.length} mastered</div>
              </div>

              {/* Preview grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
                {deck.map((c, i) => (
                  <div key={c.id} style={{
                    background: c.bucket === 2 ? '#d1fae5' : c.bucket === 1 ? '#fef3c7' : 'var(--bg)',
                    border: `1px solid ${c.bucket === 2 ? '#6ee7b7' : c.bucket === 1 ? '#fcd34d' : 'var(--border)'}`,
                    borderRadius: 10, padding: '10px 12px', fontSize: 12, fontWeight: 600,
                    color: c.bucket === 2 ? '#065f46' : c.bucket === 1 ? '#92400e' : 'var(--text)',
                  }}>
                    <div style={{ fontSize: 10, fontWeight: 700, opacity: 0.6, marginBottom: 3 }}>Card {i + 1}</div>
                    {c.front}
                  </div>
                ))}
              </div>

              {mastered === deck.length && deck.length > 0 && (
                <div style={{ marginTop: 14, textAlign: 'center' }}>
                  <div style={{ fontSize: 14, color: '#059669', fontWeight: 700, marginBottom: 8 }}>🎉 All cards mastered, {firstName}!</div>
                  <button onClick={resetDeck} style={secondaryBtn}>↺ Reset deck</button>
                </div>
              )}
            </div>
          )}

          {/* STUDYING */}
          {mode === 'studying' && curCard && (
            <div style={{ width: '100%', maxWidth: 560, display: 'flex', flexDirection: 'column', gap: 14 }}>
              {/* Progress */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text2)' }}>
                <span>Card {qIdx + 1} of {queue.length}</span>
                <span>{sessionCorrect} correct so far</span>
              </div>
              <div style={{ height: 5, background: 'var(--bg)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${(qIdx / queue.length) * 100}%`, background: 'var(--accent)', borderRadius: 3, transition: 'width 0.3s' }} />
              </div>

              {/* Flashcard */}
              <div
                onClick={() => setFlipped(f => !f)}
                style={{
                  minHeight: 260,
                  background: 'var(--bg)',
                  border: `2px solid ${flipped ? 'var(--accent)' : 'var(--border)'}`,
                  borderRadius: 16,
                  padding: '2rem',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  textAlign: 'center',
                  transition: 'border-color 0.2s',
                  boxShadow: 'var(--shadow-md)',
                  position: 'relative',
                }}
              >
                <div style={{ position: 'absolute', top: 12, right: 14, fontSize: 10, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  {flipped ? '📖 Definition' : '📌 Term — tap to flip'}
                </div>

                {!flipped ? (
                  <>
                    <div style={{ fontSize: 11, color: 'var(--text3)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Term</div>
                    <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.3, color: 'var(--text)' }}>{curCard.front}</div>
                    <div style={{ marginTop: 20, fontSize: 12, color: 'var(--text3)' }}>Tap the card to reveal the definition</div>
                  </>
                ) : (
                  <>
                    <div style={{ fontSize: 11, color: 'var(--accent)', marginBottom: 12, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Definition</div>
                    <div style={{ fontSize: 15, lineHeight: 1.7, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{curCard.back}</div>
                  </>
                )}
              </div>

              {/* Response buttons (only after flip) */}
              {flipped && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
                  <button onClick={() => respond('unsure')} style={{ padding: '12px', background: '#fee2e2', color: '#991b1b', border: '1.5px solid #fca5a5', borderRadius: 12, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                    ↺ Not sure
                  </button>
                  <button onClick={() => respond('almost')} style={{ padding: '12px', background: '#fef3c7', color: '#92400e', border: '1.5px solid #fcd34d', borderRadius: 12, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                    🤔 Almost
                  </button>
                  <button onClick={() => respond('know')} style={{ padding: '12px', background: '#d1fae5', color: '#065f46', border: '1.5px solid #6ee7b7', borderRadius: 12, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}>
                    ✓ Know it
                  </button>
                </div>
              )}

              {!flipped && (
                <div style={{ textAlign: 'center', fontSize: 12, color: 'var(--text3)' }}>
                  Tap the card to flip it, then rate how well you knew it
                </div>
              )}
            </div>
          )}

          {/* DONE */}
          {mode === 'done' && (
            <div style={{ width: '100%', maxWidth: 500, textAlign: 'center', marginTop: 40 }}>
              <div style={{ fontSize: 52, marginBottom: 12 }}>🎉</div>
              <div style={{ fontSize: 20, fontWeight: 800, marginBottom: 6 }}>Session complete, {firstName}!</div>
              <div style={{ fontSize: 14, color: 'var(--text2)', marginBottom: 4 }}>
                You got <strong>{sessionCorrect}</strong> out of <strong>{sessionTotal}</strong> correct
              </div>
              <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 24 }}>
                {mastered}/{deck.length} cards now mastered · +{XP.flashcard_session} XP earned
              </div>

              {/* Result breakdown */}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginBottom: 24 }}>
                <Bucket color="#d1fae5" textColor="#065f46" label="Mastered" count={deck.filter(c => c.bucket === 2).length} />
                <Bucket color="#fef3c7" textColor="#92400e" label="Review"   count={deck.filter(c => c.bucket === 1).length} />
                <Bucket color="#fee2e2" textColor="#991b1b" label="Learning" count={deck.filter(c => c.bucket === 0).length} />
              </div>

              <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
                {(deck.filter(c => c.bucket === 0).length + deck.filter(c => c.bucket === 1).length) > 0 && (
                  <button onClick={() => startStudy(false)} style={primaryBtn}>▶ Study again</button>
                )}
                <button onClick={() => setMode('idle')} style={secondaryBtn}>📊 View deck</button>
              </div>
            </div>
          )}

        </div>
      </section>
    </div>
  )
}

function Bucket({ color, textColor, label, count }) {
  return (
    <div style={{ flex: 1, background: color, borderRadius: 10, padding: '10px', textAlign: 'center' }}>
      <div style={{ fontSize: 20, fontWeight: 900, color: textColor }}>{count}</div>
      <div style={{ fontSize: 11, fontWeight: 700, color: textColor, marginTop: 2 }}>{label}</div>
    </div>
  )
}

const primaryBtn   = { padding: '9px 18px', background: 'var(--accent)', color: '#fff', border: 'none', borderRadius: 'var(--radius-sm)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }
const secondaryBtn = { padding: '9px 14px', background: 'var(--bg2)', color: 'var(--text2)', border: '1px solid var(--border)', borderRadius: 'var(--radius-sm)', fontSize: 13, fontWeight: 700, cursor: 'pointer' }
