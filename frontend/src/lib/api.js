/**
 * BUSE API Client
 * Handles communication with FastAPI backend.
 * Falls back gracefully to offline mode when backend is unreachable.
 */

const API_BASE = import.meta.env.VITE_API_URL || '/api';

let _online = true;
let _lastCheck = 0;

async function checkOnline() {
  if (Date.now() - _lastCheck < 5000) return _online;
  try {
    const base = API_BASE.startsWith('/') ? '' : API_BASE.replace(/\/api$/, '');
    const r = await fetch(`${base}/health`, { signal: AbortSignal.timeout(2000) });
    _online = r.ok;
  } catch {
    _online = false;
  }
  _lastCheck = Date.now();
  return _online;
}

async function apiFetch(path, options = {}) {
  const online = await checkOnline();
  if (!online) throw new Error('OFFLINE');
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  return res.json();
}

// ── Chat ────────────────────────────────────────────────────────────────────
export async function sendChat({ message, module_code, topic, chat_history, student_context }) {
  return apiFetch('/chat/', {
    method: 'POST',
    body: JSON.stringify({ message, module_code, topic, chat_history, student_context }),
  });
}

// ── Documents ───────────────────────────────────────────────────────────────
export async function uploadDocument(file, module_code, topic) {
  const online = await checkOnline();
  if (!online) throw new Error('OFFLINE');
  const form = new FormData();
  form.append('file', file);
  if (module_code) form.append('module_code', module_code);
  if (topic)       form.append('topic', topic);
  const res = await fetch(`${API_BASE}/documents/upload`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`Upload failed: ${res.status}`);
  return res.json();
}

export async function listDocuments() {
  return apiFetch('/documents/');
}

export async function deleteDocument(filename) {
  return apiFetch(`/documents/${encodeURIComponent(filename)}`, { method: 'DELETE' });
}

export async function getRagStats() {
  return apiFetch('/documents/stats');
}

// ── Quiz ────────────────────────────────────────────────────────────────────
export async function getQuiz(module_code, count = 4) {
  return apiFetch(`/quiz/${module_code}?count=${count}`);
}

export async function generateAIQuiz(module_code, topic, count = 4, difficulty = 'mixed', weak_topics = []) {
  return apiFetch('/quiz/generate', {
    method: 'POST',
    body: JSON.stringify({ module_code, topic, count, difficulty, weak_topics }),
  });
}

export async function recordQuizResult({ student_id, module_code, overall_score, topic_scores, selected_topic }) {
  return apiFetch('/students/quiz-result', {
    method: 'POST',
    body: JSON.stringify({ student_id, module_code, overall_score, topic_scores, selected_topic }),
  });
}

// ── Students ────────────────────────────────────────────────────────────────
export async function getStudent(student_id) {
  return apiFetch(`/students/${student_id}`);
}

export async function updateProgress(data) {
  return apiFetch('/students/progress', { method: 'POST', body: JSON.stringify(data) });
}

export async function submitEssay(data) {
  return apiFetch('/students/essay', { method: 'POST', body: JSON.stringify(data) });
}

// ── Essay grading (streaming) ────────────────────────────────────────────────
export async function gradeEssayStream({ essay_text, topic, module_code }) {
  const online = await checkOnline();
  if (!online) throw new Error('OFFLINE');
  const res = await fetch(`${API_BASE}/essays/grade`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ essay_text, topic, module_code }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.body; // caller reads this ReadableStream
}

// ── Projects ─────────────────────────────────────────────────────────────────
export async function getProjects(module_code) {
  return apiFetch(`/projects/?module_code=${encodeURIComponent(module_code)}`);
}

export async function projectFeedbackStream({ module_code, project_id, milestone_id, submission, student_id }) {
  const online = await checkOnline();
  if (!online) throw new Error('OFFLINE');
  const res = await fetch(`${API_BASE}/projects/feedback`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ module_code, project_id, milestone_id, submission, student_id }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.body;
}

// ── Health ──────────────────────────────────────────────────────────────────
export async function healthCheck() {
  return checkOnline();
}

export function getOnlineStatus() { return _online; }
