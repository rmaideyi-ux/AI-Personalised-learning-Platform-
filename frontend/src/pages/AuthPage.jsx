import { useState } from 'react'
import s from './AuthPage.module.css'

export default function AuthPage({ onLogin }) {
  const [form, setForm] = useState({
    name: 'Tendai Moyo', id: 'B2301234',
    degree: 'bcom_marketing', year: '1', sem: '1'
  })
  const set = (k, v) => setForm(f => ({ ...f, [k]: v }))

  return (
    <div className={s.wrap}>
      <div className={s.box}>
        <div className={s.logo}>
          <span className={s.icon}>🎓</span>
          <h1>BUSE AI University</h1>
          <p>Bindura University of Science Education</p>
        </div>

        <div className={s.field}><label>Full Name</label>
          <input value={form.name} onChange={e=>set('name',e.target.value)} placeholder="Full Name" /></div>

        <div className={s.field}><label>Student ID</label>
          <input value={form.id} onChange={e=>set('id',e.target.value)} placeholder="B0000000" /></div>

        <div className={s.field}><label>Degree Programme</label>
          <select value={form.degree} onChange={e=>set('degree',e.target.value)}>
            <option value="bcom_marketing">BCom Marketing</option>
            <option value="bsc_cs">BSc Computer Science</option>
            <option value="bsc_econ">BSc Economics</option>
            <option value="bsc_bio">BSc Biology</option>
            <option value="bsc_math">BSc Mathematics</option>
          </select></div>

        <div className={s.row}>
          <div className={s.field}><label>Year</label>
            <select value={form.year} onChange={e=>set('year',e.target.value)}>
              <option>1</option><option>2</option><option>3</option>
            </select></div>
          <div className={s.field}><label>Semester</label>
            <select value={form.sem} onChange={e=>set('sem',e.target.value)}>
              <option>1</option><option>2</option>
            </select></div>
        </div>

        <button className={s.btn} onClick={() => onLogin(form)}>
          🚀 Enter Platform
        </button>

        <p className={s.note}>Backend: FastAPI + Groq llama3-70b + ChromaDB RAG</p>
      </div>
    </div>
  )
}
