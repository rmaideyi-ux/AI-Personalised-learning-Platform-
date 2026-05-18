export default function ProgressPage({ modules, progress }) {
  return (
    <div style={{padding:'1.25rem'}}>
      <div style={{fontSize:12,fontWeight:700,color:'var(--text2)',textTransform:'uppercase',
        letterSpacing:'0.05em',marginBottom:16}}>Learning Progress</div>

      {modules.map(m => {
        const p = progress[m.code] || {}
        const scores = p.scores || []
        const avg = scores.length ? Math.round(scores.reduce((a,b)=>a+b,0)/scores.length) : 0
        const pct = p.pct || 0
        const mastery = p.mastery || {}

        return (
          <div key={m.code} style={{background:'var(--bg)',border:'1px solid var(--border)',
            borderRadius:'var(--radius)',padding:'1rem 1.25rem',marginBottom:10}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:8}}>
              <div>
                <div style={{fontSize:13,fontWeight:600}}>{m.code}: {m.name}</div>
                <div style={{fontSize:11,color:'var(--text2)',marginTop:2}}>
                  Quiz avg: {avg}% · {scores.length} quiz{scores.length!==1?'zes':''} taken
                </div>
              </div>
              <div style={{fontSize:15,fontWeight:700,color:'var(--accent)'}}>{pct}%</div>
            </div>

            <div style={{height:5,background:'var(--bg3)',borderRadius:3,overflow:'hidden',marginBottom:12}}>
              <div style={{height:'100%',background:'var(--accent)',borderRadius:3,width:`${pct}%`,transition:'width 0.4s'}}/>
            </div>

            <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
              {m.topics.map(t => {
                const lv = mastery[t] || 'average'
                const map = {strong:['#d1fae5','#065f46'],average:['#fef3c7','#92400e'],weak:['#fee2e2','#991b1b']}
                const [bg,color] = map[lv] || map.average
                return (
                  <span key={t} style={{fontSize:11,padding:'3px 10px',borderRadius:10,background:bg,color}}>
                    {t}: {lv}
                  </span>
                )
              })}
            </div>
          </div>
        )
      })}

      {/* Recommendations */}
      <div style={{background:'var(--bg)',border:'1px solid var(--border)',borderRadius:'var(--radius)',
        padding:'1rem 1.25rem',marginTop:4}}>
        <div style={{fontSize:12,fontWeight:700,color:'var(--text2)',marginBottom:12}}>Study Recommendations</div>
        {modules.map(m => {
          const weak = Object.entries(progress[m.code]?.mastery||{}).filter(([,v])=>v==='weak').map(([k])=>k)
          return (
            <div key={m.code} style={{padding:'8px 0',borderBottom:'1px solid var(--border)',fontSize:13}}>
              {weak.length>0
                ? <span>📌 <strong>{m.code}</strong>: Revise {weak.join(', ')}</span>
                : <span>✅ <strong>{m.code}</strong>: On track</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}
