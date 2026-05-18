# 🎓 BUSE AI University Platform

**Bindura University of Science Education — AI-Powered Learning System**

A full-stack RAG (Retrieval-Augmented Generation) university platform with:
- **FastAPI** backend (Python)
- **Groq llama3-70b** for AI generation (free tier)
- **ChromaDB** persistent vector database
- **sentence-transformers** for semantic embeddings (runs locally, offline)
- **React + Vite** frontend with Service Worker (offline-capable)
- **Voice** — Text-to-Speech + Speech-to-Text in browser

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    BUSE AI Platform                     │
├───────────────────┬─────────────────────────────────────┤
│  React Frontend   │          FastAPI Backend            │
│  (Vite + PWA)     │                                     │
│                   │  ┌──────────────┐ ┌─────────────┐  │
│  - Dashboard      │  │  RAG Engine  │ │  Groq API   │  │
│  - AI Lecturer    │  │  ChromaDB    │ │  llama3-70b │  │
│  - Quiz           │  │  sentence-   │ │  (free)     │  │
│  - Notes Upload   │  │  transformers│ └─────────────┘  │
│  - Progress       │  └──────────────┘                  │
│                   │                                     │
│  Service Worker   │  Student progress stored in JSON    │
│  (offline cache)  │  ChromaDB persisted to disk        │
└───────────────────┴─────────────────────────────────────┘
```

**RAG Pipeline:**
```
Lecturer uploads PDF
       ↓
Extract text (pypdf)
       ↓
Chunk into 400-word segments with 80-word overlap
       ↓
Generate embeddings (all-MiniLM-L6-v2, runs locally)
       ↓
Store in ChromaDB (persists to disk at ./chroma_db)
       ↓
Student asks question
       ↓
Embed query → cosine similarity search → top 5 chunks
       ↓
Inject chunks into Groq prompt as grounded context
       ↓
AI teaches from actual notes + Zimbabwe examples
```

**Offline Mode:**
- Service Worker caches app shell → works offline
- ChromaDB on disk → indexing persists
- Groq API unreachable → returns cached/offline message
- embeddings run locally → no internet needed for indexing

---

## 🚀 Quick Start

### 1. Clone and set up backend

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Configure environment
cp .env.example .env
# Edit .env and add your GROQ_API_KEY
```

### 2. Get free Groq API key

1. Go to **https://console.groq.com**
2. Sign up (free)
3. Create an API key
4. Paste it in `backend/.env` as `GROQ_API_KEY=gsk_...`

### 3. Start the backend

```bash
cd backend
python main.py
# → Server running at http://localhost:8000
# → API docs at http://localhost:8000/docs
```

### 4. Set up and start frontend

```bash
cd frontend
npm install
npm run dev
# → App running at http://localhost:3000
```

### 5. Upload lecture notes

1. Open `http://localhost:3000`
2. Log in as a student
3. Go to **Upload Notes**
4. Select the module (e.g. CS201)
5. Drop PDF or text files
6. Wait for indexing (a few seconds per file)
7. Go to **AI Lecturer** — it now teaches from your notes!

---

## 📁 Project Structure

```
buse_platform/
├── backend/
│   ├── main.py                  # FastAPI app entry point
│   ├── requirements.txt
│   ├── .env.example
│   ├── services/
│   │   └── rag_service.py       # ChromaDB + embeddings + Groq
│   └── routers/
│       ├── chat.py              # AI Lecturer endpoint
│       ├── documents.py         # PDF upload + RAG indexing
│       ├── students.py          # Progress tracking
│       └── quiz.py              # Quiz bank + AI quiz generation
└── frontend/
    ├── index.html
    ├── vite.config.js
    ├── package.json
    ├── .env.example
    └── src/
        ├── main.jsx
        ├── App.jsx
        ├── index.css
        ├── lib/
        │   ├── api.js           # Backend client (online/offline aware)
        │   └── curriculum.js    # All degree/module data
        ├── components/
        │   ├── Topbar.jsx
        │   └── Sidebar.jsx
        └── pages/
            ├── AuthPage.jsx
            ├── Dashboard.jsx
            ├── LecturerPage.jsx # RAG chat + voice
            ├── QuizPage.jsx     # Static + AI-generated quizzes
            ├── NotesPage.jsx    # Upload + manage RAG knowledge base
            └── ProgressPage.jsx
```

---

## 🌐 Free Deployment

### Backend → Render.com (free tier)

1. Push backend to GitHub
2. Create a new **Web Service** on render.com
3. Set **Build Command**: `pip install -r requirements.txt`
4. Set **Start Command**: `uvicorn main:app --host 0.0.0.0 --port $PORT`
5. Add environment variable: `GROQ_API_KEY=gsk_...`
6. Note your Render URL: `https://your-app.onrender.com`

### Frontend → Vercel / Netlify (free)

1. Set `VITE_API_URL=https://your-app.onrender.com/api` in `.env.local`
2. Run `npm run build`
3. Deploy `dist/` folder to Vercel or Netlify

---

## 🔧 Configuration

| Variable | Default | Description |
|----------|---------|-------------|
| `GROQ_API_KEY` | — | **Required.** Free at console.groq.com |
| `GROQ_MODEL` | `llama3-70b-8192` | Groq model to use |
| `EMBED_MODEL` | `all-MiniLM-L6-v2` | Local embedding model (6MB) |
| `CHROMA_PATH` | `./chroma_db` | Where ChromaDB stores vectors |
| `CHUNK_SIZE` | `400` | Words per chunk |
| `CHUNK_OVERLAP` | `80` | Overlap between chunks |

---

## 🤖 How the AI Adapts

```python
# In rag_service.py
if avg_score < 50:
    → Simplify explanations, more analogies, step-by-step
elif avg_score > 75:
    → Go deeper, skip basics, advanced extensions
else:
    → Clear structured pace

if weak_topics:
    → Focus explanations on those topics
```

---

## 📱 Features

| Feature | Status |
|---------|--------|
| Auto curriculum by degree/year/semester | ✅ |
| PDF/text note upload | ✅ |
| Semantic RAG (ChromaDB + sentence-transformers) | ✅ |
| AI Lecturer with Groq llama3-70b | ✅ |
| Voice TTS + STT | ✅ (browser) |
| Adaptive learning engine | ✅ |
| AI-generated quiz questions from notes | ✅ |
| Progress tracking | ✅ |
| Offline mode (Service Worker) | ✅ |
| Zimbabwe-specific examples | ✅ |
| PWA installable | ✅ |
