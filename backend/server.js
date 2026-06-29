/*
 * CatchUp — Express backend
 * POST /summarize  →  calls Groq API  →  returns structured summary
 *
 * Usage:
 *   cp .env.example .env       (then fill in your GROQ_API_KEY)
 *   npm install
 *   node server.js
 */

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import Groq from 'groq-sdk';

const PORT = process.env.PORT || 3000;
const MODEL = 'llama-3.3-70b-versatile';

// ── Validate environment ─────────────────────────────────────

if (!process.env.GROQ_API_KEY) {
  console.error('❌  GROQ_API_KEY is not set. Create a .env file with GROQ_API_KEY=your_key');
  process.exit(1);
}

// ── Groq client ──────────────────────────────────────────────

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// ── System prompts ───────────────────────────────────────────

const JSON_SCHEMA_INSTRUCTION = `
IMPORTANT: Respond ONLY with a valid JSON object (no markdown, no code fences) using exactly this schema:
{
  "decisions": "bullet-point list or null if none",
  "unresolved": "bullet-point list or null if none",
  "actionItems": "bullet-point list or null if none",
  "oneLiner": "one sentence"
}`;

// For WhatsApp-style chats
const PROMPT_CHAT = `You are a conversation analyst. Given a WhatsApp group or direct message conversation, extract exactly:
1) DECISIONS - things that were confirmed or agreed upon by participants
2) UNRESOLVED - open questions or topics nobody answered
3) ACTION ITEMS - who needs to do what (include names where mentioned)
4) ONE LINER - the single most important thing to know about this conversation

Be brutal about brevity. Only include things explicitly said. Ignore greetings and small talk.
${JSON_SCHEMA_INSTRUCTION}`;

// For Gmail email threads
const PROMPT_EMAIL = `You are an email analyst. Given an email thread, extract exactly:
1) DECISIONS - conclusions or agreements reached across the thread
2) UNRESOLVED - questions asked that were never answered, or items still pending
3) ACTION ITEMS - specific tasks assigned or requested, with the responsible person where stated
4) ONE LINER - the single most important thing to know: what is this thread ultimately about and where does it stand?

Be brutal about brevity. Focus on facts and explicit commitments, not intent. Ignore signatures, auto-footers, and legal disclaimers.
${JSON_SCHEMA_INSTRUCTION}`;

// ── Express app ──────────────────────────────────────────────

const app = express();

app.use(express.json({ limit: '200kb' }));

// Allow all origins — safe because this server only runs on localhost.
// Content scripts send requests with the page origin (e.g. mail.google.com),
// not chrome-extension://, so we can't whitelist by extension origin here.
app.use(cors());

// ── Health check ─────────────────────────────────────────────

app.get('/', (_req, res) => {
  res.json({ status: 'ok', service: 'CatchUp backend', model: MODEL });
});

// ── Summarize endpoint ───────────────────────────────────────

app.post('/summarize', async (req, res) => {
  const { conversation, type } = req.body;

  if (!conversation || typeof conversation !== 'string') {
    return res.status(400).json({ error: 'Missing or invalid "conversation" field in request body.' });
  }

  if (conversation.trim().length < 20) {
    return res.status(400).json({ error: 'Conversation is too short to summarize.' });
  }

  // Pick prompt based on source type; default to chat prompt
  const systemPrompt = type === 'email' ? PROMPT_EMAIL : PROMPT_CHAT;

  try {
    const completion = await groq.chat.completions.create({
      model: MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: conversation },
      ],
      temperature: 0.3,   // lower = more factual, less creative
      max_tokens: 1024,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0]?.message?.content;

    if (!raw) {
      return res.status(502).json({ error: 'Groq returned an empty response.' });
    }

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // If the model ignored the JSON instruction, return the raw text in oneLiner
      console.warn('[CatchUp] Model did not return valid JSON, falling back to raw text.');
      return res.json({
        decisions: null,
        unresolved: null,
        actionItems: null,
        oneLiner: raw.slice(0, 300),
      });
    }

    // Normalize each field to string | null regardless of what the model returned
    const normalize = (v) => {
      if (!v) return null;
      if (Array.isArray(v)) return v.join('\n');
      if (typeof v === 'object') return JSON.stringify(v);
      const s = String(v).trim();
      return /^(null|none|n\/a|-)$/i.test(s) ? null : s;
    };

    return res.json({
      decisions:   normalize(parsed.decisions),
      unresolved:  normalize(parsed.unresolved),
      actionItems: normalize(parsed.actionItems),
      oneLiner:    normalize(parsed.oneLiner) || '—',
    });

  } catch (err) {
    console.error('[CatchUp] Groq API error:', err);

    // Groq SDK surfaces status codes on err.status
    if (err.status === 401) {
      return res.status(502).json({ error: 'Invalid Groq API key. Check your .env file.' });
    }
    if (err.status === 429) {
      return res.status(429).json({ error: 'Groq rate limit reached. Wait a moment and try again.' });
    }

    return res.status(502).json({ error: 'Groq API error: ' + (err.message || 'Unknown error') });
  }
});

// ── Start ────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`✅  CatchUp backend running at http://localhost:${PORT}`);
  console.log(`    Model: ${MODEL}`);
  console.log(`    Press Ctrl+C to stop.\n`);
});
