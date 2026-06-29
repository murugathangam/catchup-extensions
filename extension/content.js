/* ============================================================
   CatchUp — content script
   Runs on: https://web.whatsapp.com/*
             https://mail.google.com/*
   ============================================================ */

const BACKEND_URL = 'http://localhost:3000/summarize';
const MAX_MESSAGES = 100; // WhatsApp cap
const MAX_EMAILS   = 20;  // Gmail thread cap

const SITE = location.hostname.includes('whatsapp') ? 'whatsapp' : 'gmail';

// ── Bootstrap ────────────────────────────────────────────────

if (SITE === 'whatsapp') {
  bootstrapWhatsApp();
} else {
  bootstrapGmail();
}

// ── WhatsApp bootstrap ───────────────────────────────────────

function bootstrapWhatsApp() {
  // Wait for WA's React tree to render, then inject once
  function tryInject() {
    if (document.querySelector('#app') || document.querySelector('[data-testid="default-user"]')) {
      injectButton();
    }
  }

  const readyObserver = new MutationObserver(() => {
    if (document.querySelector('#app')) {
      readyObserver.disconnect();
      injectButton();
    }
  });
  readyObserver.observe(document.body, { childList: true, subtree: true });
  tryInject();

  // Re-inject if WA's SPA navigation removes our button
  const bodyObserver = new MutationObserver(() => {
    if (!document.getElementById('catchup-btn')) injectButton();
  });
  bodyObserver.observe(document.body, { childList: true });
}

// ── Gmail bootstrap ──────────────────────────────────────────

function bootstrapGmail() {
  let lastUrl = location.href;

  // Gmail is an SPA — watch for URL changes (thread open/close)
  const navObserver = new MutationObserver(() => {
    if (location.href !== lastUrl) {
      lastUrl = location.href;
      onGmailNavigate();
    }
  });
  navObserver.observe(document.body, { childList: true, subtree: true });

  // Also try immediately if a thread is already open
  onGmailNavigate();
}

function onGmailNavigate() {
  document.getElementById('catchup-btn')?.remove();

  // Only inject when a thread is open — Gmail thread URLs look like #inbox/<id>
  const isThreadOpen = /^#[a-z]+\/\w/.test(location.hash);
  if (!isThreadOpen) return;

  // Wait for Gmail to finish rendering the thread, then inject unconditionally.
  // If the user clicks and nothing is scrapeable they'll get a friendly error card.
  setTimeout(injectButton, 1000);
}

// ── Inject floating button (shared) ─────────────────────────

function injectButton() {
  if (document.getElementById('catchup-btn')) return;

  const btn = document.createElement('button');
  btn.id = 'catchup-btn';
  btn.innerHTML = '⚡ Catch me up';
  btn.title = SITE === 'gmail'
    ? 'Summarize this email thread with CatchUp'
    : 'Summarize this conversation with CatchUp';
  btn.addEventListener('click', handleCatchUp);
  document.body.appendChild(btn);
}

// ── Main handler (shared) ────────────────────────────────────

async function handleCatchUp() {
  const btn = document.getElementById('catchup-btn');
  setButtonLoading(btn, true);

  try {
    const scraped = SITE === 'gmail' ? scrapeGmailThread() : scrapeWhatsAppMessages();

    if (!scraped) {
      const hint = SITE === 'gmail'
        ? 'Open an email thread with visible messages, then try again.'
        : 'Open a chat with visible messages, then try again.';
      showErrorCard('Nothing to summarize', hint);
      return;
    }

    const summary = await fetchSummary(scraped);
    showResultCard(summary, scraped);

  } catch (err) {
    console.error('[CatchUp]', err);

    if (err.name === 'TypeError' && err.message.includes('fetch')) {
      showErrorCard(
        'Backend not reachable',
        'Make sure the CatchUp server is running:\n\ncd backend && node server.js'
      );
    } else {
      showErrorCard('Something went wrong', err.message || 'Unknown error. Check the console.');
    }
  } finally {
    setButtonLoading(btn, false);
  }
}

// ── WhatsApp scraper ─────────────────────────────────────────

function scrapeWhatsAppMessages() {
  const SELECTORS = [
    '[data-testid="msg-container"]',
    '[data-testid="conv-msg"]',
    '.message-in, .message-out',
    '._21Ahp',
    '[data-id]',
  ];

  let rows = [];
  for (const sel of SELECTORS) {
    rows = Array.from(document.querySelectorAll(sel));
    if (rows.length > 5) break;
  }

  if (rows.length === 0) return null;

  const slice = rows.slice(-MAX_MESSAGES);
  const lines = [];

  for (const row of slice) {
    const text = extractWAText(row);
    if (!text) continue;
    const sender = extractWASender(row);
    lines.push(sender ? `${sender}: ${text}` : text);
  }

  if (lines.length === 0) return null;

  return {
    text: lines.join('\n'),
    count: lines.length,
    label: `${lines.length} message${lines.length !== 1 ? 's' : ''}`,
    type: 'chat',
  };
}

function extractWAText(row) {
  const copyable = row.querySelector('[data-testid="msg-text"], .copyable-text span, ._11JPr span');
  if (copyable) return copyable.innerText.trim();

  const clone = row.cloneNode(true);
  clone.querySelectorAll('[data-testid="msg-meta"], .tail-container, svg').forEach(el => el.remove());
  const text = clone.innerText.trim().replace(/\n{3,}/g, '\n\n');
  return text.length > 1 ? text : '';
}

function extractWASender(row) {
  const nameEl = row.querySelector(
    '[data-testid="msg-participant-name"], ._2WP9Q span, .copyable-text [aria-label]'
  );
  return nameEl ? nameEl.innerText.trim() : '';
}

// ── Gmail scraper ────────────────────────────────────────────

function scrapeGmailThread() {
  // Subject — try several selectors Gmail has used over the years
  const subjectEl = document.querySelector('.hP, [data-thread-id] h2, .ha h2, [data-legacy-thread-id] h2');
  const subject = subjectEl?.innerText?.trim() || '(no subject)';

  // ── Try structured per-email scraping first ──────────────────
  // Gmail wraps each message in .gs (or similar). Try several.
  const EMAIL_CONTAINER_SELECTORS = [
    '.gs',
    '[data-message-id]',
    '.adn.ads',
    '.adn',
  ];

  let emailEls = [];
  for (const sel of EMAIL_CONTAINER_SELECTORS) {
    emailEls = Array.from(document.querySelectorAll(sel));
    if (emailEls.length > 0) break;
  }

  if (emailEls.length > 0) {
    const slice = emailEls.slice(-MAX_EMAILS);
    const parts = [];

    for (const el of slice) {
      const sender = extractGmailSender(el);
      const bodyText = extractGmailBody(el);
      if (!bodyText) continue;
      parts.push(`[${sender}]\n${bodyText}`);
    }

    if (parts.length > 0) {
      return {
        text: `Subject: ${subject}\n\n` + parts.join('\n\n---\n\n'),
        count: parts.length,
        label: `${parts.length} email${parts.length !== 1 ? 's' : ''} in thread`,
        type: 'email',
        subject,
      };
    }
  }

  // ── Broad fallback: grab all visible email body text on the page ──
  // This catches newer Gmail layouts where class names have changed.
  const BODY_SELECTORS = [
    '.a3s',           // decoded message body (most reliable across versions)
    '.ii.gt',         // message body wrapper
    '[data-message-id] [role="listitem"]',
    '.nH .ii',
  ];

  const allBodies = [];
  for (const sel of BODY_SELECTORS) {
    const els = Array.from(document.querySelectorAll(sel));
    if (els.length > 0) {
      for (const el of els.slice(-MAX_EMAILS)) {
        const clone = el.cloneNode(true);
        clone.querySelectorAll('.gmail_quote, blockquote, .gmail_attr, script, style').forEach(n => n.remove());
        const t = clone.innerText.trim().replace(/\n{3,}/g, '\n\n');
        if (t.length > 20) allBodies.push(t);
      }
      break;
    }
  }

  if (allBodies.length > 0) {
    return {
      text: `Subject: ${subject}\n\n` + allBodies.join('\n\n---\n\n'),
      count: allBodies.length,
      label: `${allBodies.length} email${allBodies.length !== 1 ? 's' : ''} in thread`,
      type: 'email',
      subject,
    };
  }

  return null;
}

function extractGmailBody(emailEl) {
  // Ordered from most to least specific
  const BODY_SELECTORS = [
    '.a3s.aiL',
    '.a3s',
    '.ii.gt .a3s',
    '.ii.gt',
    '[data-message-id] .ii',
  ];

  for (const sel of BODY_SELECTORS) {
    const bodyEl = emailEl.querySelector(sel);
    if (!bodyEl) continue;

    const clone = bodyEl.cloneNode(true);
    clone.querySelectorAll('.gmail_quote, blockquote, .gmail_attr, script, style').forEach(n => n.remove());
    const text = clone.innerText.trim().replace(/\n{3,}/g, '\n\n');
    if (text.length > 10) return text;
  }
  return '';
}

function extractGmailSender(emailEl) {
  // .gD carries name/email attributes in classic + current Gmail
  const gd = emailEl.querySelector('.gD');
  if (gd) {
    const name  = gd.getAttribute('name')  || gd.innerText.trim();
    const email = gd.getAttribute('email') || '';
    return email ? `${name} <${email}>` : name;
  }
  // Newer Gmail sometimes uses span with email in title attribute
  const titled = emailEl.querySelector('[email], [data-hovercard-id]');
  if (titled) {
    return titled.getAttribute('name') || titled.innerText.trim() || 'Unknown sender';
  }
  const fallback = emailEl.querySelector('.go, .g2');
  return fallback?.innerText?.trim() || 'Unknown sender';
}

// ── Backend call ─────────────────────────────────────────────

async function fetchSummary({ text, type }) {
  const res = await fetch(BACKEND_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversation: text, type }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(err.error || `HTTP ${res.status}`);
  }

  return res.json(); // { decisions, unresolved, actionItems, oneLiner }
}

// ── Result card UI ───────────────────────────────────────────

function showResultCard(summary, scraped) {
  removeOverlay();

  const overlay = document.createElement('div');
  overlay.id = 'catchup-overlay';

  const card = document.createElement('div');
  card.id = 'catchup-card';

  const titleLabel = scraped.type === 'email'
    ? (scraped.subject ? `"${scraped.subject}"` : 'Email Thread')
    : 'Conversation';

  card.innerHTML = `
    <div class="catchup-header">
      <div class="catchup-title">
        <div class="catchup-title-icon">${scraped.type === 'email' ? '📧' : '⚡'}</div>
        CatchUp Summary
      </div>
      <button class="catchup-close" title="Close">✕</button>
    </div>
    ${scraped.type === 'email' ? `<div class="catchup-subject">${escapeHtml(titleLabel)}</div>` : ''}
    <div class="catchup-divider"></div>

    ${buildSection('✅', 'Decisions', summary.decisions)}
    ${buildSection('❓', 'Unresolved', summary.unresolved)}
    ${buildSection('📋', 'Action Items', summary.actionItems)}
    ${buildOneLiner(summary.oneLiner)}

    <div class="catchup-footer">
      Summarized ${scraped.label} · Powered by Groq
    </div>
  `;

  overlay.appendChild(card);
  document.body.appendChild(overlay);

  card.querySelector('.catchup-close').addEventListener('click', removeOverlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) removeOverlay(); });
  document.addEventListener('keydown', escListener);
}

function buildSection(icon, label, content) {
  // Treat empty strings, "null", "none", "n/a" as empty
  const isEmpty = !content
    || (typeof content === 'string' && /^(null|none|n\/a|-)$/i.test(content.trim()));

  const body = isEmpty
    ? `<div class="catchup-section-body" style="color:#475569;font-style:italic">None noted</div>`
    : `<div class="catchup-section-body">${formatBullets(content)}</div>`;

  return `
    <div class="catchup-section">
      <div class="catchup-section-label">
        <span class="section-icon">${icon}</span>${label}
      </div>
      ${body}
    </div>
  `;
}

function buildOneLiner(text) {
  return `
    <div class="catchup-section">
      <div class="catchup-section-label">
        <span class="section-icon">💡</span>One Liner
      </div>
      <div class="catchup-oneliner">${escapeHtml(text || '—')}</div>
    </div>
  `;
}

function formatBullets(value) {
  // Normalize whatever the model returned into a plain string
  let text;
  if (Array.isArray(value)) {
    text = value.join('\n');
  } else if (typeof value === 'object' && value !== null) {
    text = JSON.stringify(value);
  } else {
    text = String(value ?? '');
  }

  const lines = text.split('\n').map(l => l.replace(/^[\-\*\•\d+\.]\s*/, '').trim()).filter(Boolean);
  if (lines.length <= 1) return `<div>${escapeHtml(text)}</div>`;
  return `<ul>${lines.map(l => `<li>${escapeHtml(l)}</li>`).join('')}</ul>`;
}

function showErrorCard(title, message) {
  removeOverlay();

  const overlay = document.createElement('div');
  overlay.id = 'catchup-overlay';

  const card = document.createElement('div');
  card.id = 'catchup-card';

  card.innerHTML = `
    <div class="catchup-header">
      <div class="catchup-title">
        <div class="catchup-title-icon">⚡</div>
        CatchUp
      </div>
      <button class="catchup-close" title="Close">✕</button>
    </div>
    <div class="catchup-divider"></div>
    <div class="catchup-error">
      <div class="catchup-error-icon">⚠️</div>
      <div class="catchup-error-title">${escapeHtml(title)}</div>
      <div class="catchup-error-msg">${escapeHtml(message)}</div>
    </div>
  `;

  overlay.appendChild(card);
  document.body.appendChild(overlay);

  card.querySelector('.catchup-close').addEventListener('click', removeOverlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) removeOverlay(); });
  document.addEventListener('keydown', escListener);
}

// ── Helpers ──────────────────────────────────────────────────

function escListener(e) {
  if (e.key === 'Escape') removeOverlay();
}

function removeOverlay() {
  document.getElementById('catchup-overlay')?.remove();
  document.removeEventListener('keydown', escListener);
}

function setButtonLoading(btn, isLoading) {
  if (!btn) return;
  if (isLoading) {
    btn.classList.add('loading');
    btn.innerHTML = '<span class="catchup-spinner"></span> Summarizing…';
  } else {
    btn.classList.remove('loading');
    btn.innerHTML = '⚡ Catch me up';
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
