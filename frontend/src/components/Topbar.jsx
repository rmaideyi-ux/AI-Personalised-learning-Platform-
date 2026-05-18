// Topbar.jsx
export default function Topbar({ student, online, ragChunks, navigate }) {
  const statusColor = online ? '#059669' : '#dc2626'
  const statusText  = online ? 'Backend online' : 'Offline mode'
  return (
    <header style={{ background:'var(--bg)', borderBottom:'1px solid var(--border)', height:52,
      display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 1rem', flexShrink:0 }}>
      <div style={{ display:'flex', alignItems:'center', gap:12 }}>
        <span style={{ fontWeight:700, fontSize:15, color:'var(--accent)' }}>🎓 BUSE AI</span>
        <span style={{ fontSize:12, color:'var(--text2)', background:'var(--bg2)', padding:'3px 10px',
          borderRadius:20, border:'1px solid var(--border)' }}>
          {student?.name} · {student?.degName?.replace('BSc ','')}
        </span>
        <span style={{ fontSize:11, padding:'3px 10px', borderRadius:20, border:`1px solid ${statusColor}`,
          color:statusColor, background: online ? '#d1fae5' : '#fee2e2', display:'flex', gap:5, alignItems:'center' }}>
          <span style={{ width:6, height:6, borderRadius:'50%', background:statusColor, display:'inline-block' }}/>
          {statusText}
        </span>
      </div>
      <div style={{ display:'flex', gap:8, alignItems:'center' }}>
        <span style={{ fontSize:11, color:'var(--text2)' }}>
          {ragChunks > 0 ? `📚 ${ragChunks} chunks indexed` : '📄 No notes yet'}
        </span>
        <button onClick={() => navigate('notes')} style={{ fontSize:12, padding:'5px 12px',
          background:'var(--bg2)', border:'1px solid var(--border)', borderRadius:'var(--radius-sm)',
          cursor:'pointer', color:'var(--text)' }}>
          Upload Notes
        </button>
      </div>
    </header>
  )
}
