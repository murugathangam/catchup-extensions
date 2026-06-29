# ⚡ CatchUp — WhatsApp Web Conversation Summarizer

CatchUp is a Chrome extension that adds a floating button to WhatsApp Web. One click and you get a clean, AI-generated summary of the open chat — decisions made, open questions, action items, and the single most important takeaway.

---

## Project Structure

```
CatchUp/
├── extension/          # Chrome extension (load this folder in Chrome)
│   ├── manifest.json
│   ├── content.js
│   ├── styles.css
│   ├── popup.html
│   └── icons/
│       ├── icon16.png
│       ├── icon48.png
│       └── icon128.png
└── backend/            # Local Node.js server
    ├── server.js
    ├── package.json
    └── .env.example    # Copy to .env and fill in your key
```

---

## Setup

### 1 · Get a Groq API key

1. Sign up (free) at [console.groq.com](https://console.groq.com)
2. Create an API key under **API Keys**

### 2 · Run the backend server

```bash
cd CatchUp/backend

# Install dependencies
npm install

# Create your .env file
cp .env.example .env
# → open .env and paste your GROQ_API_KEY

# Start the server
node server.js
# or, for auto-restart on file changes:
npm run dev
```

You should see:
```
✅  CatchUp backend running at http://localhost:3000
    Model: llama-3.3-70b-versatile
```

Keep this terminal open while using the extension.

### 3 · Install the Chrome extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (toggle, top-right)
3. Click **Load unpacked**
4. Select the `CatchUp/extension/` folder
5. The CatchUp icon should appear in your toolbar

> **Icons:** The extension ships without icon PNGs to keep the repo lightweight.  
> To add real icons, place `icon16.png`, `icon48.png`, and `icon128.png` in `extension/icons/`.  
> Any 16×16, 48×48, and 128×128 PNG images will work.  
> If the icons folder is missing, Chrome will load the extension without an icon — that's fine.

---

## Usage

1. Make sure the backend server is running (step 2 above).
2. Open [web.whatsapp.com](https://web.whatsapp.com) and open any chat.
3. Scroll up to load more messages if you want a longer summary.
4. Click the **⚡ Catch me up** button in the bottom-right corner.
5. Wait ~2 seconds — a summary card will appear with:
   - ✅ **Decisions** — things agreed upon
   - ❓ **Unresolved** — open questions no one answered
   - 📋 **Action Items** — who needs to do what
   - 💡 **One Liner** — the single most important thing to know
6. Press **✕** or click outside the card (or press `Escape`) to close it.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Button doesn't appear | Reload WhatsApp Web; check that the extension is enabled |
| "Backend not reachable" | Start the server: `cd backend && node server.js` |
| "Invalid Groq API key" | Check your `.env` file — make sure `GROQ_API_KEY` is correct |
| "No messages found" | Open a chat with visible text messages first |
| Rate limit error | Free Groq tier has limits — wait 30 seconds and retry |

---

## How it works

```
WhatsApp Web (browser)
  └─ content.js scrapes last 100 visible messages
        └─ POST /summarize  →  localhost:3000
              └─ Groq API (llama-3.3-70b-versatile)
                    └─ structured JSON summary
                          └─ rendered as overlay card
```

The extension never sends data to any third-party server directly. All traffic goes to your local backend, which then calls Groq.

---

## Privacy

- No data is stored. Each summarization request is stateless.
- Conversation text is sent to Groq's API for inference. Review [Groq's privacy policy](https://groq.com/privacy-policy/) if handling sensitive chats.
- Your API key lives only in the local `.env` file and is never exposed to the browser.
