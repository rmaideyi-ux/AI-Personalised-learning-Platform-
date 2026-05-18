// NotesPage.jsx
import { useState, useEffect } from 'react'
import { uploadDocument, listDocuments, deleteDocument, getRagStats } from '../lib/api.js'

export default function NotesPage({ modules, setRagChunks, online }) {
  const [docs, setDocs]           = useState([])
  const [assignMod, setAssignMod] = useState('general')
  const [uploading, setUploading] = useState(false)
  const [loadingStats, setLoadingStats] = useState(false)
  const [stats, setStats]         = useState(null)
  const [dragover, setDragover]   = useState(false)
  const [error, setError]         = useState('')
  const [uploadResults, setUploadResults] = useState([]) // [{name, ok, msg}]

  useEffect(() => {
    if (online) loadStats()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online])

  const loadStats = async () => {
    setLoadingStats(true)
    try {
      const s = await getRagStats()
      setStats(s)
      setDocs(s.documents || [])
      setRagChunks(s.total_chunks || 0)
      setError('')
    } catch (e) {
      setError(`Could not load knowledge base stats: ${e.message}`)
    } finally {
      setLoadingStats(false)
    }
  }

  const handleFiles = async (files) => {
    if (!files?.length) return
    if (!online) { setError('Backend offline — connect to the server to upload notes.'); return }
    setUploading(true)
    setUploadResults([])
    setError('')
    const results = []
    for (const file of files) {
      try {
        const res = await uploadDocument(file, assignMod !== 'general' ? assignMod : null, null)
        setRagChunks(res.total_chunks)
        results.push({ name: file.name, ok: true, msg: `${res.chunks} chunks indexed` })
      } catch (e) {
        results.push({ name: file.name, ok: false, msg: e.message })
      }
    }
    setUploadResults(results)
    await loadStats()
    setUploading(false)
  }

  const handleDelete = async (src) => {
    if (!confirm(`Delete "${src}" from knowledge base?`)) return
    try {
      await deleteDocument(src)
      await loadStats()
    } catch (e) {
      setError(`Could not delete "${src}": ${e.message}`)
    }
  }

  return (
    <div style={{ padding:'1.25rem', maxWidth:680 }}>
      <div style={{ fontSize:12, fontWeight:700, color:'var(--text2)', textTransform:'uppercase',
        letterSpacing:'0.05em', marginBottom:16 }}>📄 Upload Lecture Notes — RAG Knowledge Base</div>

      <div style={{ background:'#ede9fe', border:'1px solid #c4b5fd', borderRadius:'var(--radius-sm)',
        padding:'10px 14px', fontSize:13, color:'#5b21b6', marginBottom:'1rem' }}>
        📌 Upload course outlines, lecture notes, tutorials, exams, PDFs, DOCX, PPTX, or text notes. The server extracts text, chunks it into {stats ? '~400' : '~400'}-word segments,
        generates semantic embeddings using <strong>sentence-transformers</strong>, and stores them in <strong>ChromaDB</strong>.
        When you ask questions, the AI retrieves the most relevant chunks and teaches from your actual notes.
      </div>

      {!online && <div style={{ background:'#fee2e2', border:'1px solid #fca5a5', borderRadius:'var(--radius-sm)',
        padding:'10px 14px', fontSize:13, color:'#991b1b', marginBottom:'1rem' }}>
        ⚠️ Backend offline — file uploads require the FastAPI server to be running.
      </div>}

      {error && (
        <div style={{ background:'#fee2e2', border:'1px solid #fca5a5', borderRadius:'var(--radius-sm)',
          padding:'10px 14px', fontSize:13, color:'#991b1b', marginBottom:'1rem',
          display:'flex', justifyContent:'space-between', alignItems:'center' }}>
          <span>⚠️ {error}</span>
          <button onClick={() => setError('')} style={{ fontSize:11, padding:'2px 8px', background:'transparent',
            border:'1px solid #fca5a5', borderRadius:5, color:'#991b1b', cursor:'pointer' }}>✕</button>
        </div>
      )}

      {/* Module selector */}
      <div style={{ background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'var(--radius)',
        padding:'1rem 1.25rem', marginBottom:'1rem' }}>
        <div style={{ fontSize:12, fontWeight:700, color:'var(--text2)', marginBottom:10 }}>Assign to Module</div>
        <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
          <Chip label="General" active={assignMod==='general'} onClick={()=>setAssignMod('general')}/>
          {modules.map(m => (
            <Chip key={m.code} label={m.code} active={assignMod===m.code} onClick={()=>setAssignMod(m.code)}/>
          ))}
        </div>

        {/* Drop zone */}
        <div onDragOver={e=>{e.preventDefault();setDragover(true)}}
          onDragLeave={()=>setDragover(false)}
          onDrop={e=>{e.preventDefault();setDragover(false);handleFiles(e.dataTransfer.files)}}
          onClick={()=>!uploading&&document.getElementById('fi').click()}
          style={{ marginTop:14, border:`2px dashed ${dragover?'var(--accent)':'var(--border2)'}`,
            borderRadius:'var(--radius)', padding:'2rem', textAlign:'center', cursor:'pointer',
            background: dragover?'#eff6ff':'transparent', transition:'all 0.2s' }}>
          <div style={{ fontSize:'2.5rem' }}>📂</div>
          <div style={{ fontWeight:600, fontSize:15, marginTop:6 }}>
            {uploading ? 'Uploading & indexing...' : 'Drop files here or click to browse'}
          </div>
          <div style={{ fontSize:12, color:'var(--text2)', marginTop:3 }}>PDF, DOCX, PPTX, TXT, MD — multiple files supported</div>
          {uploading && <div style={{ marginTop:10, width:40, height:40, border:'3px solid #eff6ff',
            borderTopColor:'var(--accent)', borderRadius:'50%', animation:'spin 0.8s linear infinite', margin:'10px auto 0' }}/>}
        </div>
        <input id="fi" type="file" accept=".pdf,.docx,.pptx,.txt,.md,.doc,.ppt" multiple style={{display:'none'}}
          onChange={e=>handleFiles(e.target.files)}/>

        {uploadResults.length > 0 && (
          <div style={{ marginTop:12, display:'flex', flexDirection:'column', gap:5 }}>
            {uploadResults.map((r, i) => (
              <div key={i} style={{ display:'flex', alignItems:'center', gap:8, fontSize:12,
                padding:'6px 10px', borderRadius:6,
                background: r.ok ? '#d1fae5' : '#fee2e2',
                border: `1px solid ${r.ok ? '#6ee7b7' : '#fca5a5'}`,
                color: r.ok ? '#065f46' : '#991b1b' }}>
                <span>{r.ok ? '✓' : '✗'}</span>
                <span style={{ fontWeight:600, flex:1 }}>{r.name}</span>
                <span style={{ opacity:0.75 }}>{r.msg}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Indexed docs */}
      <div style={{ background:'var(--bg)', border:'1px solid var(--border)', borderRadius:'var(--radius)',
        padding:'1rem 1.25rem' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:12 }}>
          <div style={{ fontSize:12, fontWeight:700, color:'var(--text2)' }}>Indexed Knowledge Base</div>
          <div style={{ fontSize:12, color:'var(--text2)' }}>
            {loadingStats
              ? <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}><span style={{ width:12, height:12, border:'2px solid var(--border)', borderTopColor:'var(--accent)', borderRadius:'50%', display:'inline-block', animation:'spin 0.8s linear infinite' }} /> Loading...</span>
              : `${stats?.total_chunks||0} chunks total`
            }
          </div>
        </div>
        {docs.length === 0
          ? <p style={{ color:'var(--text2)', fontSize:13 }}>{loadingStats ? 'Fetching knowledge base...' : 'No notes indexed yet.'}</p>
          : docs.map(d => (
            <div key={d.source} style={{ display:'flex', alignItems:'center', gap:10,
              padding:'10px 0', borderBottom:'1px solid var(--border)' }}>
              <span style={{ fontSize:20 }}>📄</span>
              <div style={{ flex:1 }}>
                <div style={{ fontSize:13, fontWeight:500 }}>{d.source}</div>
                <div style={{ fontSize:11, color:'var(--text2)' }}>{d.module || 'General'}</div>
              </div>
              <span style={{ fontSize:10, background:'#d1fae5', color:'#065f46', padding:'2px 8px', borderRadius:10 }}>✓ Indexed</span>
              <button onClick={()=>handleDelete(d.source)}
                style={{ fontSize:12, padding:'3px 8px', background:'#fee2e2', color:'#991b1b',
                  border:'none', borderRadius:6, cursor:'pointer' }}>✕</button>
            </div>
          ))
        }
      </div>
    </div>
  )
}

function Chip({ label, active, onClick }) {
  return (
    <button onClick={onClick} style={{ fontSize:12, padding:'5px 12px', borderRadius:20, cursor:'pointer',
      border:`1px solid ${active?'var(--accent)':'var(--border)'}`,
      background: active?'var(--accent)':'var(--bg2)',
      color: active?'#fff':'var(--text2)', fontWeight: active?600:400 }}>
      {label}
    </button>
  )
}
