# âš¡ CatchUp â€” WhatsApp Web Conversation Summarizer

CatchUp is a Chrome extension that adds a floating button to WhatsApp Web. One click and you get a clean, AI-generated summary of the open chat â€” decisions made, open questions, action items, and the single most important takeaway.

---

## Project Structure

```
CatchUp/
â”œâ”€â”€ extension/          # Chrome extension (load this folder in Chrome)
â”‚   â”œâ”€â”€ manifest.json
â”‚   â”œâ”€â”€ content.js
â”‚   â”œâ”€â”€ styles.css
â”‚   â”œâ”€â”€ popup.html
â”‚   â””â”€â”€ icons/
â”‚       â”œâ”€â”€ icon16.png
â”‚       â”œâ”€â”€ icon48.png
â”‚       â””â”€â”€ icon128.png
â””â”€â”€ backend/            # Local Node.js server
    â”œâ”€â”€ server.js
    â”œâ”€â”€ package.json
    â””â”€â”€ .env.example    # Copy to .env and fill in your key
```

---

## Setup

### 1 Â· Get a Groq API key

1. Sign up (free) at [console.groq.com](https://console.groq.com)
2. Create an API key under **API Keys**

### 2 Â· Run the backend server

```bash
cd CatchUp/backend

# Install dependencies
npm install

# Create your .env file
cp .env.example .env
# â†’ open .env and paste your GROQ_API_KEY

# Start the server
node server.js
# or, for auto-restart on file changes:
npm run dev
```

You should see:
```
âœ…  CatchUp backend running at http://localhost:3000
    Model: llama-3.3-70b-versatile
```

Keep this terminal open while using the extension.

### 3 Â· Install the Chrome extension

1. Open Chrome and go to `chrome://extensions/`
2. Enable **Developer mode** (toggle, top-right)
3. Click **Load unpacked**
4. Select the `CatchUp/extension/` folder
5. The CatchUp icon should appear in your toolbar

> **Icons:** The extension ships without icon PNGs to keep the repo lightweight.  
> To add real icons, place `icon16.png`, `icon48.png`, and `icon128.png` in `extension/icons/`.  
> Any 16Ã—16, 48Ã—48, and 128Ã—128 PNG images will work.  
> If the icons folder is missing, Chrome will load the extension without an icon â€” that's fine.

---

## Usage

1. Make sure the backend server is running (step 2 above).
2. Open [web.whatsapp.com](https://web.whatsapp.com) and open any chat.
3. Scroll up to load more messages if you want a longer summary.
4. Click the **âš¡ Catch me up** button in the bottom-right corner.
5. Wait ~2 seconds â€” a summary card will appear with:
   - âœ… **Decisions** â€” things agreed upon
   - â“ **Unresolved** â€” open questions no one answered
   - ðŸ“‹ **Action Items** â€” who needs to do what
   - ðŸ’¡ **One Liner** â€” the single most important thing to know
6. Press **âœ•** or click outside the card (or press `Escape`) to close it.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| Button doesn't appear | Reload WhatsApp Web; check that the extension is enabled |
| "Backend not reachable" | Start the server: `cd backend && node server.js` |
| "Invalid Groq API key" | Check your `.env` file â€” make sure `GROQ_API_KEY` is correct |
| "No messages found" | Open a chat with visible text messages first |
| Rate limit error | Free Groq tier has limits â€” wait 30 seconds and retry |

---

## How it works

```
WhatsApp Web (browser)
  â””â”€ content.js scrapes last 100 visible messages
        â””â”€ POST /summarize  â†’  localhost:3000
              â””â”€ Groq API (llama-3.3-70b-versatile)
                    â””â”€ structured JSON summary
                          â””â”€ rendered as overlay card
```

The extension never sends data to any third-party server directly. All traffic goes to your local backend, which then calls Groq.

---

## Privacy

- No data is stored. Each summarization request is stateless.
- Conversation text is sent to Groq's API for inference. Review [Groq's privacy policy](https://groq.com/privacy-policy/) if handling sensitive chats.
- Your API key lives only in the local `.env` file and is never exposed to the browser.

