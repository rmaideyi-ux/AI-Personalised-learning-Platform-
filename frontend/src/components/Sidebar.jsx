import { moduleSupportsProject } from '../lib/curriculum.js'

const NAV = [
  { id:'dashboard', label:'Dashboard',    icon:'🏠' },
  { id:'lecturer',  label:'AI Lecturer',  icon:'🤖' },
  { id:'quiz',      label:'Quiz',         icon:'✏️' },
  { id:'essays',    label:'Essays',       icon:'A+' },
  { id:'projects',  label:'Projects',     icon:'🏗️' },
  { id:'progress',  label:'Progress',     icon:'📊' },
]

export default function Sidebar({ modules, currentMod, view, navigate, progress }) {
  const projectModules = modules.filter(moduleSupportsProject)

  return (
    <aside style={{ width:210, background:'var(--bg)', borderRight:'1px solid var(--border)',
      display:'flex', flexDirection:'column', overflowY:'auto', flexShrink:0 }}>
      <div style={{ padding:'10px 0' }}>
        <div style={{ fontSize:10, fontWeight:700, color:'var(--text3)', padding:'0 14px', marginBottom:4,
          textTransform:'uppercase', letterSpacing:'0.06em' }}>Navigation</div>
        {NAV.map(n => (
          <button key={n.id} onClick={() => navigate(n.id)}
            style={{ width:'100%', display:'flex', alignItems:'center', gap:9, padding:'8px 14px',
              fontSize:13, color: view===n.id ? 'var(--accent)' : 'var(--text2)',
              background: view===n.id ? '#eff6ff' : 'none',
              fontWeight: view===n.id ? 700 : 400,
              border:'none', cursor:'pointer', textAlign:'left' }}>
            <span>{n.icon}</span>{n.label}
          </button>
        ))}
        {projectModules.length === 0 && (
          <div style={{ padding: '2px 14px 8px 37px', fontSize: 10, color: 'var(--text3)', lineHeight: 1.4 }}>
            Projects appear only for project-based modules.
          </div>
        )}
      </div>

      <div style={{ padding:'8px 0' }}>
        <div style={{ fontSize:10, fontWeight:700, color:'var(--text3)', padding:'0 14px', marginBottom:4,
          textTransform:'uppercase', letterSpacing:'0.06em' }}>Modules</div>
        {modules.map(m => {
          const pct = progress[m.code]?.pct || 0
          const isActive = currentMod?.code === m.code
          return (
            <button key={m.code} onClick={() => navigate('lecturer', m)}
              style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'space-between',
                padding:'6px 14px 6px 26px', fontSize:12,
                color: isActive ? 'var(--accent)' : 'var(--text2)',
                fontWeight: isActive ? 700 : 400,
                background: isActive ? '#eff6ff' : 'none', border:'none', cursor:'pointer', textAlign:'left' }}>
              <span>{m.code}</span>
              <span style={{ fontSize:10, background:'var(--bg3)', borderRadius:10, padding:'1px 7px',
                color:'var(--text3)' }}>{pct}%</span>
            </button>
          )
        })}
      </div>
    </aside>
  )
}
