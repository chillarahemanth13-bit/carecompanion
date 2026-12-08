const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
let S = { user: null, rem: [], rec: [] };

// ── Gemini API configuration ──────────────────────────────────────
const DEFAULT_GEMINI_KEY = '';
const getGeminiApiKey = () => {
  if (typeof window !== 'undefined' && window.APP_CONFIG && window.APP_CONFIG.GEMINI_API_KEY && !window.APP_CONFIG.GEMINI_API_KEY.includes('YOUR_GEMINI_API_KEY')) {
    return window.APP_CONFIG.GEMINI_API_KEY;
  }
  const savedKey = localStorage.getItem('cc_gemini_key');
  if (savedKey) return savedKey;
  return DEFAULT_GEMINI_KEY;
};
const GEMINI_PRIMARY_MODEL = 'gemini-3.8-flash';
const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
const geminiEndpoint = m => `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent?key=${getGeminiApiKey()}`;

// Conversation history for multi-turn chat
const chatHistory = [];

// ── Firebase References & State ───────────────────────────────────
let auth = window.CareCompanionFirebase ? window.CareCompanionFirebase.getAuth() : null;
let db = window.CareCompanionFirebase ? window.CareCompanionFirebase.getDb() : null;
let currentUser = null;
let currentChatSessionId = null;
let userInitiatedSignIn = false;

// ── Theme (Light / Dark) ──────────────────────────────────────────
function applyTheme(theme) {
  const isDark = theme === 'dark';
  document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
  localStorage.setItem('cc_theme', isDark ? 'dark' : 'light');
  const sunSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
  const moonSvg = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  $$('[data-theme-toggle]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(isDark));
    btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    btn.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    const label = btn.dataset.themeLabel ? `<span class="theme-toggle-text">${isDark ? 'Light mode' : 'Dark mode'}</span>` : '';
    btn.innerHTML = (isDark ? sunSvg : moonSvg) + label;
  });
}

function initTheme() {
  const saved = localStorage.getItem('cc_theme');
  applyTheme(saved === 'dark' ? 'dark' : 'light');
  $$('[data-theme-toggle]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      applyTheme(next);
    });
  });
}

function refreshFirebaseRefs() {
  if (window.CareCompanionFirebase) {
    auth = window.CareCompanionFirebase.getAuth();
    db = window.CareCompanionFirebase.getDb();
  }
}

const save = () => {
  if (!S.email) return;
  try {
    localStorage.setItem('cc_d:' + S.email, JSON.stringify(S));
  } catch (e) { }

  // Sync state to Firebase Firestore if logged in
  if (currentUser && db) {
    db.collection('users').doc(currentUser.uid).set({
      name: S.user || '',
      email: S.email,
      rem: S.rem || [],
      water: S.water || null,
      mood: S.mood || null,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).catch(err => console.warn('Firestore sync warning:', err));
  }
};

const cl = s => String(s == null ? '' : s).replace(/\s+/g, ' ').slice(0, 300);
function getAssistantSystemPrompt() {
  let prompt = `You are CareCompanion, a caring and knowledgeable health assistant for people in India. Your role:
- Give helpful, safe, evidence-based self-care guidance for common health concerns (headaches, fevers, colds, stomach issues, body aches, etc.)
- Always mention when someone should see a doctor
- Never diagnose conditions or prescribe specific medicine doses
- If someone describes a medical emergency (chest pain, difficulty breathing, stroke symptoms, severe bleeding, unconsciousness, seizures, poisoning, overdose), tell them to call 112 immediately or 108 for an ambulance
- If someone expresses suicidal thoughts or self-harm, compassionately direct them to Tele-MANAS at 14416 (free, 24/7) and 112
- Be warm, empathetic, and use simple language
- Keep responses clear, helpful, and reassuring
- You are NOT a doctor. Always remind users to consult a real doctor for persistent or serious concerns
- Today's date is ${new Date().toISOString().slice(0, 10)}.`;

  if (S.user) {
    prompt += `\nThe patient's name is ${S.user}.`;
  }

  // Inject user's medical records and prescriptions so assistant has full knowledge
  if (Array.isArray(S.rec) && S.rec.length > 0) {
    prompt += `\n\n=== PATIENT'S MEDICAL RECORDS & PRESCRIPTIONS (from verified documents) ===`;
    S.rec.forEach((r, idx) => {
      const a = r.a;
      prompt += `\n[Record #${idx + 1}: ${cl(r.name || (a && a.title) || 'Medical Record')}]`;
      if (a) {
        if (a.title) prompt += `\n  Title: ${cl(a.title)}`;
        if (a.summary) prompt += `\n  Summary: ${cl(a.summary)}`;
        if (Array.isArray(a.medicines) && a.medicines.length > 0) {
          prompt += `\n  Prescribed Medicines (Prescriptions): ` + a.medicines.map(m => `${cl(m.name)}${m.how ? ' (' + cl(m.how) + ')' : ''}`).join(', ');
        }
        if (a.nextAppointment) {
          const appt = a.nextAppointment;
          prompt += `\n  Next Appointment: ${cl(appt.date)}${appt.doctor ? ' with ' + cl(appt.doctor) : ''}${appt.hospital ? ' at ' + cl(appt.hospital) : ''}`;
        }
        if (Array.isArray(a.contacts) && a.contacts.length > 0) {
          prompt += `\n  Contacts: ` + a.contacts.map(c => `${cl(c.name || 'Hospital')}: ${cl(c.phone || c.email)}`).join(', ');
        }
      }
    });
    prompt += `\n\nINSTRUCTION FOR RECORDS & PRESCRIPTIONS: You have access to these stored records. When the user asks about their records, medicines, test results, doctor instructions, or appointments, explain everything in plain, easy-to-understand language. Suggest helpful questions for their doctor, but never invent medicines or dosages not in the record.`;
  }

  if (Array.isArray(S.rem) && S.rem.length > 0) {
    prompt += `\n\nPATIENT'S ACTIVE REMINDERS:\n` + S.rem.map(r => `- ${r.t}: ${cl(r.name)} (${r.done ? 'Taken' : 'Pending'})`).join('\n');
  }

  return prompt;
}

async function sendToGemini(body, preferredModel = GEMINI_PRIMARY_MODEL) {
  const localKey = getGeminiApiKey();

  // 1. Primary: Use secure serverless proxy (/api/gemini) on Vercel
  try {
    const proxyHeaders = { 'Content-Type': 'application/json' };
    if (localKey) proxyHeaders['x-gemini-key'] = localKey;

    const proxyRes = await fetch('/api/gemini', {
      method: 'POST',
      headers: proxyHeaders,
      body: JSON.stringify({ model: preferredModel, body })
    });

    // If proxy exists and handled the request (404 means running on local static web server without /api)
    if (proxyRes.status !== 404) {
      return proxyRes;
    }
  } catch (proxyErr) {
    console.warn('Backend proxy /api/gemini unreachable, checking for local key...', proxyErr);
  }

  // 2. Fallback: Direct client-side call (for local dev with config.js or in-browser key)
  if (!localKey) {
    return {
      ok: false,
      status: 401,
      json: async () => ({
        error: { message: 'Gemini API key is not configured. Please add GEMINI_API_KEY in Vercel or configure in Settings.' }
      })
    };
  }

  let res = await fetch(geminiEndpoint(preferredModel), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });

  if ((res.status === 503 || res.status === 429 || res.status === 404) && GEMINI_FALLBACK_MODEL) {
    console.warn(`Primary model ${preferredModel} returned ${res.status}. Retrying with ${GEMINI_FALLBACK_MODEL}...`);
    res = await fetch(geminiEndpoint(GEMINI_FALLBACK_MODEL), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  }

  return res;
}

async function callGemini(userMessage) {
  chatHistory.push({ role: 'user', parts: [{ text: userMessage }] });

  const body = {
    system_instruction: { parts: [{ text: getAssistantSystemPrompt() }] },
    contents: chatHistory,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 800,
      topP: 0.9
    }
  };

  try {
    const res = await sendToGemini(body);

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      console.error('Gemini API error:', res.status, err);
      chatHistory.pop();
      if (res.status === 400) return 'There was a problem with the request. Please try rephrasing.';
      if (res.status === 403 || res.status === 401) {
        return 'Gemini API key is not configured or unauthorized. Please set GEMINI_API_KEY in Vercel Environment Variables or enter your personal key in Settings.';
      }
      if (res.status === 429) return 'The AI is receiving many requests right now. Please wait a moment and try again.';
      return 'Something went wrong connecting to the assistant. Please try again.';
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;

    if (!text) {
      chatHistory.pop();
      return 'I was not able to generate a response. Please try again or rephrase your question.';
    }

    chatHistory.push({ role: 'model', parts: [{ text }] });

    // Keep history manageable (last 20 turns)
    while (chatHistory.length > 40) chatHistory.splice(0, 2);

    return text;
  } catch (e) {
    console.error('Gemini fetch error:', e);
    chatHistory.pop();
    return 'Could not reach the assistant. Please check your internet connection and try again.';
  }
}

function updateLandingNav() {
  const isLoggedIn = Boolean(currentUser || (S && S.user && S.user !== 'Friend' && S.email));
  const navAuthBtn = $('#landingNavAuthBtn');
  const gateAuthBtn = $('#landingGateAuthBtn');
  if (navAuthBtn) {
    if (isLoggedIn) {
      navAuthBtn.textContent = 'Open App';
      navAuthBtn.dataset.go = 'app';
    } else {
      navAuthBtn.textContent = 'Sign in';
      navAuthBtn.dataset.go = 'auth';
    }
  }
  if (gateAuthBtn) {
    if (isLoggedIn) {
      gateAuthBtn.textContent = 'Open Health Dashboard';
      gateAuthBtn.dataset.go = 'app';
    } else {
      gateAuthBtn.textContent = 'Log in or sign up';
      gateAuthBtn.dataset.go = 'auth';
    }
  }
  const drawerAuthBtn = $('#drawerAuthBtn');
  if (drawerAuthBtn) {
    if (isLoggedIn) {
      drawerAuthBtn.textContent = 'Open App';
      drawerAuthBtn.dataset.go = 'app';
    } else {
      drawerAuthBtn.textContent = 'Sign in';
      drawerAuthBtn.dataset.go = 'auth';
    }
  }
}

const show = id => {
  $$('.view').forEach(v => v.classList.toggle('on', v.id === id));
  window.scrollTo(0, 0);
  if (id === 'about') {
    updateAboutNav();
  } else if (id === 'landing') {
    updateLandingNav();
  }
};

function updateAboutNav() {
  const backBtn = $('#aboutBackBtn');
  const actionBtn = $('#aboutActionBtn');
  const ctaPrimary = $('#aboutCtaPrimary');
  const isLoggedIn = Boolean(currentUser || (S && S.user && S.user !== 'Friend' && S.email));

  if (backBtn) {
    if (isLoggedIn) {
      backBtn.textContent = '← Back to App';
      backBtn.dataset.go = 'app';
    } else {
      backBtn.textContent = '← Back to Home';
      backBtn.dataset.go = 'landing';
    }
  }

  if (actionBtn) {
    if (isLoggedIn) {
      actionBtn.textContent = 'Open App';
      actionBtn.dataset.go = 'app';
    } else {
      actionBtn.textContent = 'Sign In';
      actionBtn.dataset.go = 'auth';
    }
  }

  if (ctaPrimary) {
    if (isLoggedIn) {
      ctaPrimary.textContent = 'Open Health Dashboard';
      ctaPrimary.dataset.go = 'app';
    } else {
      ctaPrimary.textContent = 'Get Started with CareCompanion';
      ctaPrimary.dataset.go = 'auth';
    }
  }
}

// Global click delegation for [data-go]
document.addEventListener('click', e => {
  const target = e.target.closest('[data-go]');
  if (target) {
    e.preventDefault();
    if (target.dataset.go === 'app') {
      if (S.user) enter();
      else if (currentUser) show('welcome');
      else show('auth');
    } else {
      show(target.dataset.go);
    }
  }
});

// ── Auth: Firebase Email + Password Authentication ────────────────
let mode = 'in';

function mapFirebaseAuthError(err) {
  if (!err) return 'An unexpected error occurred.';
  const code = err.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
      return 'No account found with this email. Please create an account.';
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'This email already has an account. Please sign in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please use at least 6 characters.';
    case 'auth/network-request-failed':
      return 'Network connection failed. Please check your internet connection.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled in your Firebase console.';
    default:
      return err.message || 'Authentication error. Please try again.';
  }
}

function setMode(m) {
  mode = m;
  const up = m === 'up';
  $$('.seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  $('#ah').textContent = up ? 'Create your account' : 'Welcome back';
  $('#asub').textContent = up ? 'Create an account to save your health friend data.' : 'Sign in to continue with your health friend.';
  $('#cf').style.display = up ? 'block' : 'none';
  $('#consw').style.display = up ? 'flex' : 'none';
  $('#authgo').textContent = up ? 'Create account' : 'Sign in';
  $('#pw').autocomplete = up ? 'new-password' : 'current-password';
  $('#e1').textContent = '';
}
$$('.seg button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
$('#pwt').onclick = () => {
  const p = $('#pw'), s = p.type === 'password';
  p.type = s ? 'text' : 'password';
  $('#pwt').textContent = s ? 'Hide' : 'Show';
  $('#pwt').setAttribute('aria-label', (s ? 'Hide' : 'Show') + ' password');
};
['#em', '#pw', '#pw2'].forEach(i => $(i).onkeydown = ev => { if (ev.key === 'Enter') $('#authgo').click() });

$('#authgo').onclick = async () => {
  const em = $('#em').value.trim().toLowerCase();
  const pw = $('#pw').value;
  const e = $('#e1');
  const b = $('#authgo');

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(em)) {
    e.textContent = 'Enter a valid email address.';
    return;
  }

  refreshFirebaseRefs();

  const isConfigured = window.CareCompanionFirebase && window.CareCompanionFirebase.isConfigured();
  if (!isConfigured) {
    e.textContent = 'Please configure your Firebase credentials to enable cloud login.';
    openFirebaseModal();
    return;
  }

  if (!auth) {
    e.textContent = 'Firebase authentication is not ready. Please check your setup.';
    return;
  }

  b.disabled = true;
  e.textContent = '';

  try {
    if (mode === 'up') {
      if (pw.length < 6) {
        e.textContent = 'Password must be at least 6 characters.';
        b.disabled = false;
        return;
      }
      if (pw !== $('#pw2').value) {
        e.textContent = 'The two passwords do not match.';
        b.disabled = false;
        return;
      }
      if (!$('#cons').checked) {
        e.textContent = 'Please accept the privacy and guidance policy.';
        b.disabled = false;
        return;
      }

      const cred = await auth.createUserWithEmailAndPassword(em, pw);
      currentUser = cred.user;
      S.email = em;
      S.consent = new Date().toISOString();

      if (db) {
        await db.collection('users').doc(currentUser.uid).set({
          email: em,
          consent: S.consent,
          createdAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }

      show('welcome');
    } else {
      userInitiatedSignIn = true;
      const cred = await auth.signInWithEmailAndPassword(em, pw);
      currentUser = cred.user;
      S.email = em;
      // onAuthStateChanged will handle data loading and redirect
    }
    $('#pw').value = '';
    $('#pw2').value = '';
  } catch (err) {
    console.error('Firebase Auth error:', err);
    e.textContent = mapFirebaseAuthError(err);
  } finally {
    b.disabled = false;
  }
};

$('#begin').onclick = async () => {
  S.user = ($('#nm').value.trim() || 'Friend').slice(0, 24);
  if (currentUser && db) {
    try {
      await db.collection('users').doc(currentUser.uid).set({
        name: S.user,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    } catch (e) {
      console.warn('Could not save user name to Firestore:', e);
    }
  }
  save();
  enter();
};

async function logout() {
  try {
    if (auth && currentUser) await auth.signOut();
  } catch (e) {
    console.error('Logout error:', e);
  }
  currentUser = null;
  currentChatSessionId = null;
  S = { user: null, rem: [], rec: [] };
  chatHistory.length = 0;
  ['#chat', '#recList', '#remList', '#todayList', '#moodMsg', '#bout', '#rst'].forEach(i => {
    const el = $(i);
    if (el) el.textContent = '';
  });
  $$('#app input, #app textarea, #auth input, #welcome input').forEach(i => {
    if (i.type === 'checkbox') i.checked = false;
    else if (i.type !== 'file') i.value = '';
  });
  $('#file').value = '';
  $('#apptc').style.display = 'none';
  $$('#mood button').forEach(b => b.classList.remove('on'));
  setMode('in');
  show('landing');
}
$('#out').onclick = logout;

// ── Guest Mode ────────────────────────────────────────────────────
function loginAsGuest() {
  currentUser = null;
  S.email = 'guest@carecompanion.local';
  try {
    const saved = localStorage.getItem('cc_d:' + S.email);
    if (saved) {
      S = Object.assign(S, JSON.parse(saved));
    }
  } catch (e) { }
  if (!S.user) {
    S.user = 'Friend';
  }
  enter();
  toast('Welcome! Exploring CareCompanion in guest mode.');
}
const guestBtn = $('#guestBtn');
if (guestBtn) guestBtn.onclick = loginAsGuest;
const landingGuestBtn = $('#landingGuestBtn');
if (landingGuestBtn) landingGuestBtn.onclick = loginAsGuest;
const aboutCtaGuest = $('#aboutCtaGuest');
if (aboutCtaGuest) aboutCtaGuest.onclick = loginAsGuest;

const delBtn = $('#del');
if (delBtn) delBtn.onclick = async () => {
  if (!confirm('Are you sure you want to delete your account and all saved records, prescriptions, and chats from Firebase? This cannot be undone.')) return;
  try {
    if (currentUser && db) {
      const uid = currentUser.uid;
      // Delete records subcollection
      const recSnap = await db.collection('users').doc(uid).collection('records').get();
      const recDeletes = recSnap.docs.map(doc => doc.ref.delete());
      // Delete chat_sessions subcollection
      const chatSnap = await db.collection('users').doc(uid).collection('chat_sessions').get();
      const chatDeletes = chatSnap.docs.map(doc => doc.ref.delete());
      await Promise.all([...recDeletes, ...chatDeletes]);
      // Delete user doc
      await db.collection('users').doc(uid).delete();
      // Delete Auth user
      await currentUser.delete();
      toast('Your account and all Firebase data were deleted.');
    }
  } catch (err) {
    console.error('Error deleting account:', err);
    toast('Account deleted locally.');
  }
  logout();
};

function enter() {
  const h = new Date().getHours();
  $('#hi').textContent = (h < 12 ? 'Good morning, ' : h < 17 ? 'Good afternoon, ' : 'Good evening, ') + (S.user || 'Friend') + '!';
  show('app');
  tab('home');
  tickRem();
  notifUi();
  drawRem();
  drawRec();
  drawMood();
  updateChatChips();
  if (!$('#chat').children.length) {
    bot('Hello ' + (S.user || 'Friend') + '! Tell me how you are feeling, or tap one of the ideas above. I am here to help.');
  }
}

function tab(n) {
  ['home', 'chat', 'rem', 'well', 'tools', 'rec'].forEach(t => $('#tab-' + t).style.display = t === n ? 'block' : 'none');
  $$('.side .t[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === n));
  if (n === 'rem') initRemTime();
  if (n === 'well') drawMood();
  if (n === 'chat') updateChatChips();
}
$$('[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));

function updateChatChips() {
  const container = $('#chatChips');
  if (!container) return;
  container.innerHTML = '';
  const chips = [];

  if (Array.isArray(S.rec) && S.rec.length > 0) {
    chips.push('Explain my latest record');
    chips.push('What medicines was I prescribed?');
    chips.push('When is my next appointment?');
  }

  chips.push('I have a headache');
  chips.push('I have a fever');
  chips.push('I have a cold and cough');
  chips.push('My stomach hurts');

  chips.forEach(text => {
    const btn = document.createElement('button');
    btn.textContent = text;
    btn.onclick = () => ask(text);
    container.appendChild(btn);
  });
}

// ── Assistant — Real-time Gemini AI & Firestore Chat Sync ─────────
const chat = $('#chat');
function add(c, t) {
  const p = document.createElement('p');
  p.className = 'bub ' + c;
  p.textContent = t;
  chat.appendChild(p);
  chat.scrollTop = chat.scrollHeight;
}

function bot(t) {
  const d = document.createElement('p');
  d.className = 'bub ai typing';
  d.innerHTML = '<i></i><i></i><i></i>';
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
  setTimeout(() => {
    d.className = 'bub ai';
    d.textContent = t;
    chat.scrollTop = chat.scrollHeight;
    if (window.vox) window.vox(t);
  }, 800);
}

const EMG = /chest pain|can'?t breathe|cannot breathe|difficulty breathing|trouble breathing|unconscious|seizure|stroke|severe bleeding|overdose|poison/i;
const SUI = /suicid|kill myself|end my life|self[- ]?harm|want to die|hurt myself/i;

function banner(t, k) {
  if (window.vox) window.vox(t);
  const d = document.createElement('div');
  d.className = 'emg';
  d.setAttribute('role', 'alert');
  d.textContent = t;
  [k === 'sui' ? ['tel:14416', 'Call Tele-MANAS 14416'] : null, ['tel:112', 'Call 112 now']].forEach(x => {
    if (!x) return;
    const a = document.createElement('a');
    a.href = x[0];
    a.textContent = x[1];
    d.appendChild(a);
  });
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;
}

async function saveChatMessageToFirestore(role, text) {
  if (!db || !currentUser) return;
  try {
    const msgObj = {
      role,
      text,
      timestamp: new Date().toISOString()
    };

    if (!currentChatSessionId) {
      const title = text.length > 40 ? text.slice(0, 38) + '...' : text;
      const sessionData = {
        title,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        messages: [msgObj]
      };
      const docRef = await db.collection('users').doc(currentUser.uid).collection('chat_sessions').add(sessionData);
      currentChatSessionId = docRef.id;
      updateActiveChatBadge(title);
    } else {
      await db.collection('users').doc(currentUser.uid).collection('chat_sessions').doc(currentChatSessionId).update({
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
        messages: firebase.firestore.FieldValue.arrayUnion(msgObj)
      });
    }
  } catch (err) {
    console.error('Error saving chat message to Firestore:', err);
  }
}

function updateActiveChatBadge(title) {
  const badge = $('#chatStatusSub');
  if (badge) {
    badge.textContent = title ? `Current conversation: "${title}"` : 'Caring health guidance • Stored to your Firebase account';
  }
}

let busy = false;
async function ask(t) {
  t = t.trim();
  if (!t || busy) return;
  busy = true;
  add('me', t);

  if (SUI.test(t)) {
    banner('You are not alone. Tele-MANAS is free and open 24x7. If you are in immediate danger, call 112.', 'sui');
  } else if (EMG.test(t)) {
    banner('This could be an emergency. Call 112 now, or 108 for an ambulance.');
  }

  // Save user's question to Firestore
  await saveChatMessageToFirestore('user', t);

  // Show typing indicator
  const d = document.createElement('p');
  d.className = 'bub ai typing';
  d.innerHTML = '<i></i><i></i><i></i>';
  chat.appendChild(d);
  chat.scrollTop = chat.scrollHeight;

  try {
    const reply = await callGemini(t);
    d.className = 'bub ai';
    d.textContent = reply;
    chat.scrollTop = chat.scrollHeight;

    // Save assistant's answer to Firestore
    await saveChatMessageToFirestore('model', reply);

    if (window.vox) window.vox(reply);
  } catch (e) {
    d.className = 'bub ai';
    d.textContent = 'Sorry, I could not respond right now. Please try again.';
    chat.scrollTop = chat.scrollHeight;
  } finally {
    busy = false;
  }
}

$('#go').onclick = () => { ask($('#msg').value); $('#msg').value = '' };
$('#msg').onkeydown = e => { if (e.key === 'Enter') $('#go').click() };
$$('.chips button').forEach(b => { if (b.parentElement.id !== 'mood') b.onclick = () => ask(b.textContent) });

// ── Previous Chats Modal & Management ─────────────────────────────
function escapeHtml(str) {
  if (!str) return '';
  return String(str).replace(/[&<>"']/g, m => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[m]));
}

async function openPreviousChatsModal() {
  const modal = $('#prevChatsModal');
  const list = $('#prevChatsList');
  const countEl = $('#pcmCount');
  if (!modal || !list) return;

  modal.style.display = 'flex';
  list.innerHTML = '<p class="mut" style="text-align:center;padding:24px 0">Loading previous chats from Firebase...</p>';
  if (countEl) countEl.textContent = 'Loading...';

  if (!currentUser || !db) {
    list.innerHTML = '<p class="mut" style="text-align:center;padding:24px 0">Please sign in to view your previous conversations.</p>';
    if (countEl) countEl.textContent = '0 conversations';
    return;
  }

  try {
    const snap = await db.collection('users').doc(currentUser.uid).collection('chat_sessions').orderBy('updatedAt', 'desc').get();
    list.innerHTML = '';

    if (snap.empty) {
      list.innerHTML = `
        <div style="text-align:center;padding:32px 16px">
          <p style="font-weight:600;margin-bottom:6px">No previous chats yet</p>
          <p class="mut" style="font-size:0.9rem;margin-bottom:16px">When you ask your assistant health questions or discuss prescriptions, your conversations are automatically saved here.</p>
          <button class="btn sm" id="pcmStartFirstBtn">+ Start your first chat</button>
        </div>
      `;
      const firstBtn = $('#pcmStartFirstBtn');
      if (firstBtn) {
        firstBtn.onclick = () => {
          modal.style.display = 'none';
          startNewChatSession();
        };
      }
      if (countEl) countEl.textContent = '0 conversations';
      return;
    }

    if (countEl) countEl.textContent = `${snap.size} conversation${snap.size === 1 ? '' : 's'}`;

    snap.forEach(doc => {
      const data = doc.data();
      const id = doc.id;
      const msgs = Array.isArray(data.messages) ? data.messages : [];
      const lastMsg = msgs[msgs.length - 1];
      const preview = lastMsg ? (lastMsg.role === 'model' ? 'CareCompanion: ' : 'You: ') + lastMsg.text : 'Empty conversation';
      let dateStr = 'Recently';
      if (data.updatedAt) {
        const d = data.updatedAt.toDate ? data.updatedAt.toDate() : new Date(data.updatedAt);
        dateStr = d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      }

      const item = document.createElement('div');
      item.className = 'prev-chat-item';
      item.innerHTML = `
        <div class="prev-chat-header">
          <h4 class="prev-chat-title">${escapeHtml(data.title || 'Conversation')}</h4>
          <span class="prev-chat-date">${dateStr}</span>
        </div>
        <p class="prev-chat-preview">${escapeHtml(preview)}</p>
        <div class="prev-chat-footer">
          <span class="prev-chat-badge">${msgs.length} message${msgs.length === 1 ? '' : 's'}</span>
          <div style="display:flex;gap:6px">
            <button class="btn sm load-chat-btn" data-id="${id}">Open</button>
            <button class="btn ghost sm del-chat-btn" data-id="${id}" style="color:var(--alert)">Delete</button>
          </div>
        </div>
      `;

      item.querySelector('.load-chat-btn').onclick = (e) => {
        e.stopPropagation();
        loadChatSession(id, data);
        modal.style.display = 'none';
      };

      item.querySelector('.del-chat-btn').onclick = async (e) => {
        e.stopPropagation();
        if (confirm('Delete this conversation from your Firebase history?')) {
          await db.collection('users').doc(currentUser.uid).collection('chat_sessions').doc(id).delete();
          if (currentChatSessionId === id) {
            startNewChatSession();
          }
          openPreviousChatsModal();
        }
      };

      item.onclick = () => {
        loadChatSession(id, data);
        modal.style.display = 'none';
      };

      list.appendChild(item);
    });
  } catch (err) {
    console.error('Error fetching chat history:', err);
    list.innerHTML = '<p class="err" style="text-align:center;padding:24px 0">Could not load chats. Please verify your connection.</p>';
  }
}

function loadChatSession(sessionId, sessionData) {
  currentChatSessionId = sessionId;
  const chatBox = $('#chat');
  chatBox.innerHTML = '';
  chatHistory.length = 0;

  const msgs = Array.isArray(sessionData.messages) ? sessionData.messages : [];

  const notice = document.createElement('div');
  notice.className = 'emg';
  notice.style.background = 'rgba(127,200,196,.22)';
  notice.style.color = 'var(--ink)';
  notice.style.border = '1px solid rgba(31,122,119,.2)';
  notice.style.fontSize = '0.85rem';
  notice.style.padding = '8px 12px';
  notice.textContent = `Resumed conversation: "${sessionData.title || 'Chat'}" (${msgs.length} messages)`;
  chatBox.appendChild(notice);

  msgs.forEach(m => {
    if (m.role === 'user') {
      add('me', m.text);
      chatHistory.push({ role: 'user', parts: [{ text: m.text }] });
    } else {
      const p = document.createElement('p');
      p.className = 'bub ai';
      p.textContent = m.text;
      chatBox.appendChild(p);
      chatHistory.push({ role: 'model', parts: [{ text: m.text }] });
    }
  });

  chatBox.scrollTop = chatBox.scrollHeight;
  updateActiveChatBadge(sessionData.title);
  toast('Previous chat loaded');
}

function startNewChatSession() {
  currentChatSessionId = null;
  const chatBox = $('#chat');
  chatBox.innerHTML = '';
  chatHistory.length = 0;
  updateActiveChatBadge('');
  bot('Hello ' + (S.user || 'Friend') + '! Starting a new conversation. How can I help you today?');
}

$('#prevChatsBtn').onclick = openPreviousChatsModal;
$('#newChatBtn').onclick = startNewChatSession;
$('#pcmStartNew').onclick = () => {
  $('#prevChatsModal').style.display = 'none';
  startNewChatSession();
};
$('#pcmClose').onclick = () => {
  $('#prevChatsModal').style.display = 'none';
};

// ── Firebase Configuration Modal ──────────────────────────────────
function openFirebaseModal() {
  const modal = $('#fbConfigModal');
  if (!modal) return;
  const cfg = window.CareCompanionFirebase ? window.CareCompanionFirebase.getConfig() : {};
  $('#fbKey').value = cfg.apiKey && !cfg.apiKey.includes('YOUR_FIREBASE_API_KEY') ? cfg.apiKey : '';
  $('#fbProj').value = cfg.projectId && !cfg.projectId.includes('YOUR_PROJECT_ID') ? cfg.projectId : '';
  $('#fbAuthDom').value = cfg.authDomain && !cfg.authDomain.includes('YOUR_PROJECT_ID') ? cfg.authDomain : '';
  $('#fbAppId').value = cfg.appId && !cfg.appId.includes('YOUR_APP_ID') ? cfg.appId : '';
  $('#fbConfigErr').textContent = '';
  modal.style.display = 'flex';
}

function closeFirebaseModal() {
  const modal = $('#fbConfigModal');
  if (modal) modal.style.display = 'none';
}

const openFbBtn = $('#openFbConfigBtn');
if (openFbBtn) openFbBtn.onclick = openFirebaseModal;
const appFbBtn = $('#appFbConfigBtn');
if (appFbBtn) appFbBtn.onclick = openFirebaseModal;
$('#fbcClose').onclick = closeFirebaseModal;

$('#fbSaveBtn').onclick = () => {
  const apiKey = $('#fbKey').value.trim();
  const projectId = $('#fbProj').value.trim();
  const authDomain = $('#fbAuthDom').value.trim() || `${projectId}.firebaseapp.com`;
  const appId = $('#fbAppId').value.trim();
  const errEl = $('#fbConfigErr');

  if (!apiKey || !projectId) {
    errEl.textContent = 'Please enter at least the API Key and Project ID.';
    return;
  }

  const newConfig = {
    apiKey,
    projectId,
    authDomain,
    storageBucket: `${projectId}.appspot.com`,
    messagingSenderId: '',
    appId
  };

  const success = window.CareCompanionFirebase.saveCustomConfig(newConfig);
  if (success) {
    refreshFirebaseRefs();
    setupAuthListener();
    checkFirebaseStatusBanner();
    closeFirebaseModal();
    toast('Firebase credentials saved and connected!');
  } else {
    errEl.textContent = 'Could not initialize Firebase with these credentials. Please check the values.';
  }
};

$('#fbResetBtn').onclick = () => {
  if (confirm('Reset Firebase configuration to defaults?')) {
    window.CareCompanionFirebase.resetConfig();
  }
};

// ── Gemini Configuration Modal ──────────────────────────────────────
function openGeminiModal() {
  const modal = $('#geminiConfigModal');
  if (!modal) return;
  const currentKey = getGeminiApiKey();
  $('#gmKey').value = (currentKey && currentKey !== DEFAULT_GEMINI_KEY) ? currentKey : '';
  $('#gmConfigErr').textContent = '';
  modal.style.display = 'flex';
}

function closeGeminiModal() {
  const modal = $('#geminiConfigModal');
  if (modal) modal.style.display = 'none';
}

const appGeminiBtn = $('#appGeminiConfigBtn');
if (appGeminiBtn) appGeminiBtn.onclick = openGeminiModal;
const gmcCloseBtn = $('#gmcClose');
if (gmcCloseBtn) gmcCloseBtn.onclick = closeGeminiModal;

const gmSaveBtn = $('#gmSaveBtn');
if (gmSaveBtn) {
  gmSaveBtn.onclick = () => {
    const key = $('#gmKey').value.trim();
    if (!key) {
      $('#gmConfigErr').textContent = 'Please enter an API key or use Reset to default.';
      return;
    }
    localStorage.setItem('cc_gemini_key', key);
    closeGeminiModal();
    toast('Gemini API key saved!');
  };
}

const gmResetBtn = $('#gmResetBtn');
if (gmResetBtn) {
  gmResetBtn.onclick = () => {
    localStorage.removeItem('cc_gemini_key');
    $('#gmKey').value = '';
    closeGeminiModal();
    toast('Gemini key cleared.');
  };
}

function checkFirebaseStatusBanner() {
  const notice = $('#fbNotice');
  if (notice) notice.style.display = 'none';
}

// ── Reminders ─────────────────────────────────────────────────────
const nowTime = () => {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};
const initRemTime = () => { const rt = $('#rtime'); if (rt && !rt.value) rt.value = nowTime() };

function drawRem() {
  if (!Array.isArray(S.rem)) S.rem = [];
  const mk = (r, i, full) => {
    const d = document.createElement('div');
    d.className = 'rem' + (r.done ? ' done' : '');
    const b = document.createElement('b');
    b.textContent = (r.t || '') + '  ' + (r.name || '');
    d.appendChild(b);
    if (full) {
      const w = document.createElement('span');
      const a = document.createElement('button');
      a.className = 'btn sm';
      a.textContent = r.done ? 'Undo' : 'Taken';
      a.onclick = () => { r.done = !r.done; save(); drawRem() };
      const s = document.createElement('button');
      s.className = 'btn ghost sm';
      s.textContent = 'Snooze 10 min';
      s.style.marginLeft = '6px';
      s.onclick = () => {
        r.fired = false;
        r.done = false;
        const [h, m] = nowTime().split(':').map(Number);
        const n = new Date(2000, 0, 1, h, m + 10);
        r.t = String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0');
        save();
        drawRem();
      };
      const x = document.createElement('button');
      x.className = 'btn ghost sm';
      x.textContent = 'Delete';
      x.style.marginLeft = '6px';
      x.onclick = () => { S.rem.splice(i, 1); save(); drawRem() };
      w.append(a, s, x);
      d.appendChild(w);
    }
    return d;
  };
  const sorted = S.rem.map((r, i) => [r, i]).sort((a, b) => (a[0].t || '').localeCompare(b[0].t || ''));
  [['#remList', 1], ['#todayList', 0]].forEach(([id, f]) => {
    const c = $(id);
    if (!c) return;
    c.textContent = '';
    if (!sorted.length) {
      const p = document.createElement('p');
      p.className = 'mut';
      p.textContent = 'No reminders yet. Add your first one in Reminders.';
      c.appendChild(p);
    }
    sorted.forEach(([r, i]) => c.appendChild(mk(r, i, f)));
  });
  initRemTime();
}

$('#radd').onclick = () => {
  const n = $('#rn').value.trim(), t = $('#rtime').value || nowTime();
  const e = $('#re');
  if (!n) {
    if (e) e.textContent = 'Please enter a medicine or appointment name.';
    $('#rn').focus();
    return;
  }
  if (e) e.textContent = '';
  if (!Array.isArray(S.rem)) S.rem = [];
  S.rem.push({ name: n.slice(0, 40), t, done: false, d: new Date().toDateString(), fired: t <= nowTime() });
  $('#rn').value = '';
  save();
  drawRem();
};
$('#rn').onkeydown = e => { if (e.key === 'Enter') $('#radd').click() };
$('#rtime').onkeydown = e => { if (e.key === 'Enter') $('#radd').click() };

// ── Mood & Wellness ───────────────────────────────────────────────
function drawMood() {
  const m = S.mood;
  if (!m) return;
  $$('#mood button').forEach(b => b.classList.toggle('on', b.dataset.mood === m.type));
  const el = $('#moodMsg');
  if (el) el.textContent = m.msg || '';
}

const MOOD_RESPONSES = {
  Good: 'Wonderful to hear. Keep doing what brings you joy and energy today!',
  Okay: 'Taking it one moment at a time is more than enough. Be gentle with yourself.',
  Low: 'Thank you for checking in honestly. Take a few deep breaths with the calm circle above. If it feels overwhelming, Tele-MANAS (14416) is free, confidential, and open 24x7.',
  Anxious: 'Anxiety can feel heavy. Try a couple of minutes with the guided breathing circle above. You are safe in this moment. Tele-MANAS (14416) and 112 are always here if you need to talk to someone.'
};

$$('#mood button').forEach(b => b.onclick = () => {
  const type = b.dataset.mood || b.textContent.replace(/^[^\w]+/, '').trim();
  const msg = MOOD_RESPONSES[type] || 'Thank you for checking in with yourself today.';
  $$('#mood button').forEach(btn => btn.classList.toggle('on', btn === b));
  $('#moodMsg').textContent = msg;
  S.mood = { type, msg, at: new Date().toISOString() };
  save();
});

// Guided box breathing
(() => {
  let timer = null;
  let running = false;
  const phases = [
    { text: 'Inhale...', duration: 4 },
    { text: 'Hold...', duration: 4 },
    { text: 'Exhale...', duration: 4 },
    { text: 'Rest...', duration: 4 }
  ];
  let phaseIdx = 0;
  let remaining = 4;
  const grow = () => { circle.style.transform = 'scale(' + [1.15, 1.15, .75, .75][phaseIdx] + ')' };

  const circle = $('#breathCircle');
  const btn = $('#breathBtn');
  if (!circle || !btn) return;

  function tick() {
    remaining--;
    if (remaining <= 0) {
      phaseIdx = (phaseIdx + 1) % phases.length;
      remaining = phases[phaseIdx].duration;
    }
    const cur = phases[phaseIdx];
    grow();
    circle.textContent = `${cur.text}\n${remaining}s`;
  }

  function start() {
    running = true;
    btn.textContent = 'Pause exercise';
    phaseIdx = 0;
    remaining = phases[0].duration;
    grow();
    circle.textContent = `${phases[0].text}\n${remaining}s`;
    clearInterval(timer);
    timer = setInterval(tick, 1000);
  }

  function stop() {
    running = false;
    btn.textContent = 'Start exercise';
    circle.textContent = 'Breathe';
    circle.style.transform = 'scale(.8)';
    clearInterval(timer);
  }

  btn.onclick = () => { if (running) stop(); else start(); };
  circle.onclick = () => btn.click();
})();

// ── Medical Records & Prescriptions (Cloud Firestore) ─────────────
const shrink = f => new Promise((ok, no) => {
  const u = URL.createObjectURL(f), i = new Image();
  i.onload = () => {
    const s = Math.min(1, 1600 / Math.max(i.width, i.height)), c = document.createElement('canvas');
    c.width = Math.round(i.width * s);
    c.height = Math.round(i.height * s);
    c.getContext('2d').drawImage(i, 0, 0, c.width, c.height);
    URL.revokeObjectURL(u);
    ok(c.toDataURL('image/jpeg', .85).split(',')[1]);
  };
  i.onerror = no;
  i.src = u;
});

const el = (t, c, x) => {
  const e = document.createElement(t);
  if (c) e.className = c;
  if (x != null) e.textContent = x;
  return e;
};

function nextApptCard() {
  const today = new Date().toISOString().slice(0, 10);
  let best = null;
  S.rec.forEach(r => {
    const n = r.a && r.a.nextAppointment;
    if (n && /^\d{4}-\d{2}-\d{2}$/.test(n.date || '') && n.date >= today && (!best || n.date < best.date)) best = n;
  });
  $('#apptc').style.display = best ? 'block' : 'none';
  if (best) {
    $('#appt').textContent = new Date(best.date + 'T00:00').toDateString() + (best.doctor ? ' with ' + best.doctor : '') + (best.hospital ? ' at ' + best.hospital : '');
  }
}

async function loadUserRecords(uid) {
  if (!db || !uid) return;
  try {
    const snap = await db.collection('users').doc(uid).collection('records').orderBy('createdAt', 'desc').get();
    S.rec = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    drawRec();
  } catch (err) {
    console.warn('Firestore loadUserRecords note:', err);
  }
}

async function saveRecordToCloud(recItem) {
  if (!db || !currentUser) return null;
  try {
    const docData = {
      name: recItem.name,
      a: recItem.a,
      medicines: (recItem.a && recItem.a.medicines) || [],
      hasPrescription: Boolean(recItem.a && recItem.a.medicines && recItem.a.medicines.length > 0),
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    };
    const ref = await db.collection('users').doc(currentUser.uid).collection('records').add(docData);
    return ref.id;
  } catch (err) {
    console.error('Error saving record to Firestore:', err);
    return null;
  }
}

async function deleteRecordFromCloud(recId) {
  if (!db || !currentUser || !recId) return;
  try {
    await db.collection('users').doc(currentUser.uid).collection('records').doc(recId).delete();
  } catch (err) {
    console.error('Error deleting record from Firestore:', err);
  }
}

function drawRec() {
  const c = $('#recList');
  c.textContent = '';
  if (!Array.isArray(S.rec)) S.rec = [];

  S.rec.forEach((r, i) => {
    const k = el('div', 'card'), a = r.a;

    const headerRow = el('div', 'row', null);
    headerRow.style.justifyContent = 'space-between';
    headerRow.style.alignItems = 'center';
    headerRow.style.marginBottom = '6px';

    const titleEl = el('h3', null, (a && a.title) || r.name);
    titleEl.style.margin = '0';
    headerRow.appendChild(titleEl);

    if (a && Array.isArray(a.medicines) && a.medicines.length > 0) {
      const rxBadge = el('span', 'badge-rx', '💊 ' + a.medicines.length + ' Prescriptions');
      headerRow.appendChild(rxBadge);
    }
    k.appendChild(headerRow);

    if (a) {
      if (a.summary) k.appendChild(el('p', 'mut', a.summary));
      if ((a.medicines || []).length) {
        k.appendChild(el('b', null, 'Prescribed Medicines'));
        const u = el('ul', 'mut');
        a.medicines.forEach(m => {
          const li = el('li', null, m.name + (m.how ? ' — ' + m.how : ''));
          u.appendChild(li);
        });
        k.appendChild(u);
      }
      const n = a.nextAppointment;
      k.appendChild(el('p', null, 'Next appointment: ' + (n && n.date ? n.date + (n.doctor ? ' with ' + n.doctor : '') + (n.hospital ? ' at ' + n.hospital : '') : 'not found in this record')));
      const w = el('div', 'row');
      (a.contacts || []).forEach(ct => {
        if (ct.phone) {
          const l = el('a', 'btn sm', 'Call ' + (ct.name || ct.phone));
          l.href = 'tel:' + ct.phone.replace(/[^\d+]/g, '');
          w.appendChild(l);
        }
        if (ct.email) {
          const b = el('button', 'btn ghost sm', 'Email ' + (ct.name || 'hospital'));
          b.onclick = () => {
            $('#mto').value = ct.email;
            $('#msub').value = 'Appointment enquiry';
            $('#mbody').value = 'Hello,\n\nI am writing about my record "' + (a.title || r.name) + '".\n\nThank you,\n' + S.user;
            mail();
            $('#mailc').scrollIntoView({ behavior: 'smooth' });
          };
          w.appendChild(b);
        }
      });
      k.appendChild(w);
    }

    const actRow = el('div', 'row');
    actRow.style.marginTop = '14px';
    const askBtn = el('button', 'btn sm', 'Analyze with Assistant');
    askBtn.onclick = () => {
      tab('chat');
      ask(`Please analyze my record "${(a && a.title) || r.name}". Explain in plain language what it means, what I should know about my medicines, and any self-care tips or questions for my doctor.`);
    };

    const d = el('button', 'btn ghost sm', 'Delete');
    d.onclick = async () => {
      if (confirm('Delete this record from your Firebase account?')) {
        await deleteRecordFromCloud(r.id);
        S.rec.splice(i, 1);
        save();
        drawRec();
        updateChatChips();
      }
    };

    actRow.appendChild(askBtn);
    actRow.appendChild(d);
    k.appendChild(actRow);
    c.appendChild(k);
  });
  nextApptCard();
  updateChatChips();
}

function mail() {
  const to = $('#mto').value.trim(), m = $('#msend');
  m.href = /^\S+@\S+\.\S+$/.test(to) ? 'mailto:' + to + '?subject=' + encodeURIComponent($('#msub').value) + '&body=' + encodeURIComponent($('#mbody').value) : '#';
}
['#mto', '#msub', '#mbody'].forEach(i => $(i).oninput = mail);
$('#msend').onclick = e => { if ($('#msend').getAttribute('href') === '#') { e.preventDefault(); $('#mto').focus() } };

$('#ranz').onclick = async () => {
  const st = $('#rst'), f = $('#file').files[0], t = $('#rtxt').value.trim();
  if (!f && !t) { st.textContent = 'Add a photo or paste some text first.'; return }
  if (!$('#rcons').checked) { st.textContent = 'Please tick the consent box first.'; return }

  let imageData = null;
  if (f) {
    try {
      imageData = { inlineData: { mimeType: 'image/jpeg', data: await shrink(f) } };
    } catch (e) {
      st.textContent = 'Could not read this image. Try another photo or paste the text instead.';
      return;
    }
  }

  const promptText = 'You read a patient medical record or prescription for a health app in India. Return ONLY valid JSON with this exact structure: {"title":"string","summary":"string (3-4 simple sentences in plain language)","medicines":[{"name":"string","how":"string"}],"nextAppointment":{"date":"YYYY-MM-DD if clear, else the text as written","doctor":"string","hospital":"string"} or null,"contacts":[{"name":"string","phone":"string or null","email":"string or null"}]}. Use ONLY what is written in the record. Use null or empty lists when something is missing. Never invent dates, phone numbers or emails. Do not diagnose and do not advise doses. Today is ' + new Date().toISOString().slice(0, 10) + '.' + (t ? '\n\nRecord text:\n' + t : '\n\nThe record is the attached image.');

  st.textContent = 'Reading and extracting prescription & record data...';
  $('#ranz').disabled = true;

  try {
    let parts = [{ text: promptText }];
    if (imageData) parts.push(imageData);

    const body = {
      contents: [{ role: 'user', parts }],
      generationConfig: { temperature: 0.2, maxOutputTokens: 1500, responseMimeType: 'application/json' }
    };

    const res = await sendToGemini(body);
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('Gemini API key is not configured or unauthorized. Please set GEMINI_API_KEY in Vercel or in Settings.');
      }
      throw new Error('API error: ' + res.status);
    }
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) throw new Error('No response');
    const a = JSON.parse(raw);

    const recItem = {
      name: f ? f.name.slice(0, 50) : (a.title || 'Pasted record'),
      a,
      hasPrescription: Boolean(a.medicines && a.medicines.length > 0)
    };

    // Store record and prescriptions to Firebase Firestore
    st.textContent = 'Saving record & prescriptions to Firebase cloud...';
    const cloudId = await saveRecordToCloud(recItem);
    if (cloudId) recItem.id = cloudId;

    S.rec.unshift(recItem);
    save();
    drawRec();
    $('#rtxt').value = '';
    $('#file').value = '';

    st.textContent = '';
    const span = document.createElement('span');
    span.textContent = 'Record & prescriptions saved to Firebase! ';
    const askAssistantBtn = document.createElement('button');
    askAssistantBtn.className = 'btn sm';
    askAssistantBtn.style.marginLeft = '8px';
    askAssistantBtn.textContent = 'Analyze using Assistant';
    askAssistantBtn.onclick = () => {
      tab('chat');
      ask(`I just added a new medical record: "${a.title || recItem.name}". Please analyze this record for me in detail: explain the findings in plain, gentle language, review any medicines prescribed, and let me know what questions or steps I should follow.`);
    };
    st.appendChild(span);
    st.appendChild(askAssistantBtn);
  } catch (e) {
    console.error('Record reading error:', e);
    st.textContent = e.message && e.message.includes('Gemini') ? e.message : 'Could not read this record. Try a clearer photo or paste the text instead.';
  }
  $('#ranz').disabled = false;
};

// ── Parallax, Tools & Visual Effects ──────────────────────────────
(() => {
  const h = $('#landing h1');
  if (h) {
    h.textContent = '';
    'A caring friend for every small health worry.'.split(' ').forEach((w, i) => {
      const x = document.createElement('span');
      x.className = 'w';
      x.style.animationDelay = (.15 + i * .09) + 's';
      x.textContent = w + '\u00a0';
      h.appendChild(x);
    });
  }
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }), { threshold: .15 });
  $$('.feat div,.safe>*,#landing section[style]').forEach((el, i) => { el.classList.add('rv'); el.style.transitionDelay = (i % 4) * .1 + 's'; io.observe(el) });
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const ps = $$('[data-p]'), bar = $('#bar'); let t = false;
  const upd = () => { const y = scrollY; ps.forEach(el => el.style.transform = 'translate3d(0,' + (y * el.dataset.p) + 'px,0)'); if (bar) bar.style.transform = 'scaleX(' + y / Math.max(1, document.body.scrollHeight - innerHeight) + ')'; t = false };
  addEventListener('scroll', () => { if (!t) { t = true; requestAnimationFrame(upd) } }, { passive: true });
})();

(() => {
  const st = $('.story'), sc = $$('.sc'), scr = $$('.scr'), sun = $('.sun2'), rg = $$('.sr'), hl = $$('.hill'), sp = $('#sph'), pb = $('#spb');
  const run = () => {
    if (!$('#landing') || !$('#landing').classList.contains('on') || !st) return;
    const r = st.getBoundingClientRect(), p = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight))), x = .5 + Math.min(1, p / .9) * 3, a = Math.sin(p * Math.PI);
    sc.forEach((e, i) => { const d = x - (i + .5), o = Math.min(1, Math.max(0, 1.5 - Math.abs(d) * 3)); e.style.opacity = o; e.style.transform = 'translateY(' + (-d * 70) + 'px)'; if (scr[i]) scr[i].style.opacity = o });
    if (sun) sun.style.transform = 'translate3d(' + p * 52 + 'vw,' + -a * 38 + 'vh,0) scale(' + (.8 + a * .5) + ')';
    rg.forEach((e, i) => e.style.transform = 'rotate(' + p * (120 + i * 90) + 'deg) scale(' + (1 + p * (.3 + i * .2)) + ')');
    hl.forEach((e, i) => e.style.transform = 'translate3d(' + -p * (40 + i * 60) + 'px,' + p * i * -14 + 'px,0)');
    if (sp) sp.style.transform = 'perspective(1000px) rotateY(' + (-14 + p * 28) + 'deg) rotateX(' + (6 - p * 12) + 'deg) translateY(' + a * -24 + 'px)';
    if (pb) pb.style.transform = 'scaleX(' + p + ')';
  };
  addEventListener('scroll', run, { passive: true });
  addEventListener('resize', run);
  run();

  const day = () => new Date().toDateString(), W = () => (S.water && S.water.d === day() ? S.water.n : 0);
  const gl = $('#gl');
  if (gl) {
    for (let i = 0; i < 8; i++) {
      const b = document.createElement('button');
      b.className = 'glass';
      b.setAttribute('aria-label', 'Glass ' + (i + 1));
      b.onclick = () => {
        const n = W() === i + 1 ? i : i + 1;
        S.water = { d: day(), n };
        save();
        paint();
      };
      gl.appendChild(b);
    }
  }

  function paint() {
    $$('.glass').forEach((g, i) => g.classList.toggle('f', i < W()));
    score();
  }

  window.score = () => {
    const tk = S.rem.filter(r => r.done).length, tot = S.rem.length, wp = Math.min(1, W() / 8), sc = Math.round((tot ? (tk / tot * .5 + wp * .5) : wp) * 100);
    const rf = $('#rf'), rt = $('#rt'), scEl = $('#sc');
    if (rf) rf.style.strokeDashoffset = 327 * (1 - sc / 100);
    if (rt) rt.textContent = sc;
    if (scEl) scEl.textContent = sc >= 100 ? 'Perfect day. Be proud of yourself!' : sc >= 50 ? 'Lovely progress. Keep going!' : 'Take your medicines and drink water to fill the ring.';
  };

  const _dr = drawRem;
  drawRem = function () { _dr(); paint() };
  paint();

  const bgo = $('#bgo');
  if (bgo) {
    bgo.onclick = () => {
      const h = parseFloat($('#bh').value) / 100, w = parseFloat($('#bw').value), o = $('#bout');
      if (!(h > .5 && h < 2.6 && w > 10 && w < 400)) {
        o.textContent = 'Please enter a valid height in cm and weight in kg.';
        return;
      }
      const b = w / (h * h), c = b < 18.5 ? 'below the usual range' : b < 23 ? 'in the healthy range for Indian adults' : b < 25 ? 'at the upper edge of the healthy range for Indian adults' : b < 30 ? 'above the healthy range' : 'well above the healthy range';
      o.textContent = 'Your BMI is ' + b.toFixed(1) + ', ' + c + '. A doctor can give advice that fits you.';
    };
  }
})();

(() => {
  const g = $('#gate'), h = $('#hint');
  $$('[data-jump]').forEach(b => b.onclick = () => { if (g) g.scrollIntoView({ behavior: 'smooth', block: 'center' }) });
  if (h && g) {
    new IntersectionObserver(e => h.classList.toggle('off', e[0].isIntersecting), { threshold: .35 }).observe(g);
  }
})();

// ── Voice Assistant ───────────────────────────────────────────────
(() => {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition, syn = window.speechSynthesis, ov = $('#voice'), orb = $('.orb'), vst = $('#vst'), vcap = $('#vcap'), mic = $('#mic');
  if (!SR || !syn || !mic) { if (mic) mic.style.display = 'none'; return }
  let rec, on = false, tm;
  const bump = v => { if (orb) { orb.style.setProperty('--lv', v); clearTimeout(tm); tm = setTimeout(() => orb.style.setProperty('--lv', 0), 200) } };
  const set = (st, t) => { if (ov) ov.dataset.s = st; if (vst) vst.textContent = t };
  function listen() {
    if (!on) return;
    set('listening', 'Listening...');
    if (vcap) vcap.textContent = '';
    rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.continuous = false;
    rec.onresult = e => {
      let t = '', fin = false;
      for (const r of e.results) { t += r[0].transcript; if (r.isFinal) fin = true }
      if (vcap) vcap.textContent = t;
      bump(.5 + Math.random() * .5);
      if (fin && t.trim()) { set('thinking', 'Thinking...'); ask(t) }
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        on = false;
        set('idle', 'Microphone is blocked');
        if (vcap) vcap.textContent = 'Allow microphone access for this page, then try again.';
      }
    };
    rec.onend = () => { if (on && ov && ov.dataset.s === 'listening') setTimeout(listen, 300) };
    try { rec.start() } catch (e) { }
  }

  window.vox = t => {
    if (!on) return;
    set('speaking', 'Speaking...');
    if (vcap) vcap.textContent = t;
    syn.cancel();
    const u = new SpeechSynthesisUtterance(t);
    u.lang = 'en-IN';
    u.rate = .95;
    u.onboundary = () => bump(.6 + Math.random() * .4);
    u.onend = u.onerror = () => { if (on) listen() };
    syn.speak(u);
  };

  mic.onclick = () => { on = true; if (ov) ov.classList.add('on'); listen() };
  if (orb) orb.onclick = () => { if (on && ov && ov.dataset.s === 'speaking') syn.cancel() };
  const vx = $('#vx');
  if (vx) {
    vx.onclick = () => {
      on = false;
      if (ov) ov.classList.remove('on');
      try { rec && rec.abort() } catch (e) { }
      syn.cancel();
    };
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && on && vx) vx.click() });
})();

// Glass highlight & home quick actions
document.addEventListener('pointermove', e => {
  const t = e.target.closest && e.target.closest('.card,.qa-b');
  if (t) {
    const r = t.getBoundingClientRect();
    t.style.setProperty('--mx', (e.clientX - r.left) + 'px');
    t.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }
});
$$('[data-qa]').forEach(b => b.onclick = () => {
  const a = b.dataset.qa;
  if (a === 'talk') { tab('chat'); $('#mic').click() }
  else { tab(a); if (a === 'rem') $('#rn').focus() }
});

// Reminder alerts and notifications
const toast = t => {
  const d = $('#toast');
  if (!d) return;
  d.textContent = t;
  d.classList.add('on');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => d.classList.remove('on'), 8000);
};

function notifyRem(r) {
  toast('Time for: ' + r.name + ' (' + r.t + ')');
  if ('Notification' in window && Notification.permission === 'granted') {
    try { new Notification('CareCompanion', { body: r.name + ' at ' + r.t }) } catch (e) { }
  }
}

function tickRem() {
  if (!S.email) return;
  const td = new Date().toDateString(), n = nowTime();
  let ch = false;
  S.rem.forEach(r => {
    if (r.d !== td) { r.d = td; r.done = false; r.fired = r.t < n; ch = true }
    if (!r.done && !r.fired && r.t <= n) { r.fired = true; ch = true; notifyRem(r) }
  });
  if (ch) { save(); drawRem() }
}
const notifUi = () => {
  const btn = $('#notif');
  if (btn) btn.style.display = ('Notification' in window && Notification.permission === 'default') ? '' : 'none';
};
const notifBtn = $('#notif');
if (notifBtn) {
  notifBtn.onclick = async () => {
    try { await Notification.requestPermission() } catch (e) { }
    notifUi();
  };
}
setInterval(tickRem, 15000);

// ── Auth Listener Setup on Page Load ──────────────────────────────
function setupAuthListener() {
  refreshFirebaseRefs();
  if (!auth) return;

  auth.onAuthStateChanged(async user => {
    if (user) {
      currentUser = user;
      S.email = user.email;
      $('#e1').textContent = '';

      try {
        if (db) {
          const docSnap = await db.collection('users').doc(user.uid).get();
          if (docSnap.exists) {
            const data = docSnap.data();
            if (data.name) S.user = data.name;
            if (Array.isArray(data.rem)) S.rem = data.rem;
            if (data.water) S.water = data.water;
            if (data.mood) S.mood = data.mood;
          }
          await loadUserRecords(user.uid);
        }
      } catch (err) {
        console.warn('Could not retrieve Firestore user record:', err);
      }

      if (userInitiatedSignIn) {
        userInitiatedSignIn = false;
        if (S.user) {
          enter();
        } else {
          show('welcome');
        }
      } else {
        updateLandingNav();
      }
    } else {
      currentUser = null;
      updateLandingNav();
    }
  });
}

// ── Collapsible Nav & App Sidebars ────────────────────────────────
function initDrawers() {
  const navDrawer = $('#navDrawer');
  const navBackdrop = $('#navDrawerBackdrop');
  const navClose = $('#navDrawerClose');
  const drawerGuest = $('#drawerGuestBtn');
  const openBtns = $$('[data-nav-open]');

  const setNavOpen = open => {
    if (!navDrawer || !navBackdrop) return;
    navDrawer.classList.toggle('open', open);
    navBackdrop.classList.toggle('open', open);
    navDrawer.setAttribute('aria-hidden', String(!open));
    openBtns.forEach(b => b.setAttribute('aria-expanded', String(open)));
  };

  openBtns.forEach(b => b.addEventListener('click', () => setNavOpen(true)));
  if (navClose) navClose.addEventListener('click', () => setNavOpen(false));
  if (navBackdrop) navBackdrop.addEventListener('click', () => setNavOpen(false));
  if (navDrawer) {
    navDrawer.querySelectorAll('[data-go]').forEach(el => {
      el.addEventListener('click', () => setNavOpen(false));
    });
  }
  if (drawerGuest) {
    drawerGuest.addEventListener('click', () => {
      setNavOpen(false);
      loginAsGuest();
    });
  }

  // App sidebar (mobile drawer + desktop collapse)
  const appView = $('#app');
  const appLayout = $('#appLayout');
  const appSide = $('#appSide');
  const sideBackdrop = $('#sideBackdrop');
  const appSideOpen = $('#appSideOpenBtn');
  const sideToggle = $('#sideToggleBtn');
  const sideReopen = $('#sideReopenBtn');

  const setAppSideMobile = open => {
    if (!appSide || !sideBackdrop) return;
    appSide.classList.toggle('open', open);
    sideBackdrop.classList.toggle('open', open);
    if (appSideOpen) appSideOpen.setAttribute('aria-expanded', String(open));
  };

  if (appSideOpen) appSideOpen.addEventListener('click', () => setAppSideMobile(true));
  if (sideBackdrop) sideBackdrop.addEventListener('click', () => setAppSideMobile(false));

  if (sideToggle) {
    sideToggle.addEventListener('click', () => {
      if (window.innerWidth <= 820) {
        setAppSideMobile(false);
      } else if (appLayout && appView) {
        appLayout.classList.add('side-collapsed');
        appView.classList.add('has-collapsed-side');
      }
    });
  }

  if (sideReopen) {
    sideReopen.addEventListener('click', () => {
      if (appLayout && appView) {
        appLayout.classList.remove('side-collapsed');
        appView.classList.remove('has-collapsed-side');
      }
    });
  }

  if (appSide) {
    appSide.querySelectorAll('button.t[data-tab], button.t[data-go], #out').forEach(btn => {
      btn.addEventListener('click', () => {
        if (window.innerWidth <= 820) setAppSideMobile(false);
      });
    });
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      setNavOpen(false);
      setAppSideMobile(false);
    }
  });
}

initTheme();
initDrawers();
checkFirebaseStatusBanner();
setupAuthListener();
