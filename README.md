# CareCompanion - Your Everyday Health Friend

CareCompanion is an AI-powered, empathetic personal health companion built for accessible, everyday health guidance, medication tracking, and prescription analysis. Designed with responsive aesthetics, interactive parallax storytelling, and real-time cloud synchronization.

---

## Key Features

- **Empathetic AI Health Assistant**: Powered by Google Gemini 3.5 Flash for safe, evidence-based self-care guidance, symptom triage, and medical disclaimers.
- **Real-Time Cloud Synchronization**: Firebase Authentication (Email/Password) and Cloud Firestore securely store user profiles, reminders, prescriptions, and multi-turn chat history across devices.
- **Voice-Enabled Interaction**: Hands-free conversation using the Web Speech API (SpeechRecognition and SpeechSynthesis).
- **Prescription & Medical Record Scanner**: Multimodal document and photo analysis using Gemini vision to extract medications, dosages, doctor summaries, and next appointments.
- **Medication & Routine Reminders**: Interactive daily schedule tracker with desktop notifications and check-off progress.
- **Wellness & Guided Calm**: 4-4-4-4 Box Breathing visualizer, mood logging, daily water hydration tracker, and BMI calculator.
- **Immersive Visuals**: Smooth parallax physics, 3D card tilt, hill transitions, and responsive mobile-first typography.

---

## Tech Stack

- **Frontend**: HTML5, Modern CSS3 (CSS Variables, Flexbox, Grid, Keyframe Animations), Vanilla JavaScript (ES6+).
- **AI & Vision**: Google Gemini API (`gemini-3.5-flash` with automatic fallback to `gemini-3.5-flash-lite`).
- **Cloud & Database**: Google Firebase (Authentication & Cloud Firestore).
- **Zero Build Tools Required**: Runs natively in any modern web browser without bundlers or package managers.

---

## Project Structure

```text
├── index.html            # Semantic application structure & multi-view templates
├── styles.css            # Complete custom design system & responsive styling
├── app.js                # Core logic: AI assistant, audio, voice, DOM & state
├── firebase-config.js    # Encapsulated Firebase module (Auth & Firestore)
├── config.example.js     # Safe environment template for version control
├── config.js             # Local secrets file (IGNORED by Git via .gitignore)
├── .gitignore            # Git exclusion rules protecting sensitive keys
└── README.md             # Project documentation and setup guide
```

---

## Getting Started Locally

### 1. Clone the repository
```bash
git clone https://github.com/YOUR_USERNAME/carecompanion.git
cd carecompanion
```

### 2. Configure Environment & Keys
Copy `config.example.js` to create your local `config.js`:
```bash
cp config.example.js config.js
```
Open `config.js` and insert your credentials:
1. **Gemini API Key**: Get a free API key from [Google AI Studio](https://aistudio.google.com/).
2. **Firebase Web App Config**: Get your configuration from [Firebase Console](https://console.firebase.google.com/) &rarr; *Project Settings* &rarr; *General* &rarr; *Your apps* &rarr; *Web app (`</>`)*.

> **Security Note:** `config.js` is automatically ignored by `.gitignore` so your private API keys will never be committed or leaked to GitHub.

### 3. Enable Firebase Services
In your [Firebase Console](https://console.firebase.google.com/):
- **Authentication**: Enable **Email/Password** under *Build* &rarr; *Authentication* &rarr; *Sign-in method*.
- **Firestore Database**: Create a database under *Build* &rarr; *Firestore Database* (start in test mode for development).

### 4. Run the Application
Launch with any local web server:

**Using VS Code Live Server:**
- Right-click `index.html` &rarr; **Open with Live Server** (runs on `http://127.0.0.1:5500`).

**Using Python:**
```bash
python -m http.server 5500
```
Open `http://localhost:5500` in your browser.

---

## How to Share in Realtime

### Option 1: Firebase Hosting (Recommended for Real-time Cloud Apps)
1. Install the Firebase CLI (if not already installed):
   ```bash
   npm install -g firebase-tools
   ```
2. Log in and initialize hosting:
   ```bash
   firebase login
   firebase init hosting
   ```
   - When asked for public directory, type `.` (current folder).
   - When asked to configure as single-page app, enter `No`.
   - When asked to overwrite `index.html`, enter `No`.
3. Deploy to a live HTTPS URL:
   ```bash
   firebase deploy --only hosting
   ```
   Your app will instantly be live on a secure `https://<your-project>.web.app` domain with real-time multi-device sync.

### Option 2: GitHub Pages
1. Push your repository to GitHub.
2. In your GitHub repository, go to **Settings** &rarr; **Pages**.
3. Under **Branch**, select `main` (or `master`) and folder `/ (root)`, then click **Save**.
4. Your site will be published at `https://<username>.github.io/<repo-name>/`.

### Option 3: Vercel (Recommended with Secure Serverless Backend)
1. Push your repository to GitHub.
2. Go to [vercel.com](https://vercel.com/) and import your `carecompanion` repository.
3. In **Project Settings &rarr; Environment Variables**, add:
   * **Key**: `GEMINI_API_KEY`
   * **Value**: Your Google Gemini API key from [Google AI Studio](https://aistudio.google.com/)
4. Click **Deploy**.
   * The app is served live with high-speed CDN.
   * All AI calls route automatically through the serverless proxy (`/api/gemini`), keeping your `GEMINI_API_KEY` 100% secure and invisible to visitors' browser network tabs.

---

## The Team & Creators

CareCompanion is designed, built, and maintained by:

- **Chillara Hemanth Kumar**: Co-Founder & Lead Systems / AI Architect
- **Vennapusa Purushotham**: Co-Founder & Full-Stack Engineer
- **Maddukuri Kashyap**: Co-Founder & UI/UX / Health Systems Specialist

---

## Medical Disclaimer

CareCompanion provides general wellness information, lifestyle reminders, and emotional calm. It is **not** a substitute for professional medical advice, clinical diagnosis, or treatment. 

In a medical emergency:
- **India**: Call **112** for emergency services or **108** for an ambulance.
- **Mental Health Crisis**: Call Tele-MANAS at **14416** (Toll-Free, 24/7).

---

## License

This project is licensed under the MIT License - see the LICENSE file for details.
