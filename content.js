/* DeepSeek Chat Exporter — content.js v3
   Fixes:
   - Math rendering: copy already-rendered KaTeX HTML directly (no re-parsing needed)
   - User messages: preserve full formatting (not just textContent)
   - Complete chat: scroll-sweep through virtualized list
   - Better role detection heuristics */

(function () {
  'use strict';

  /* ─── INIT: wait for chat to load ───────────────────────────────────────── */
  let injected = false;
  let initTimer = null;

  const observer = new MutationObserver(() => {
    clearTimeout(initTimer);
    initTimer = setTimeout(tryInit, 1000);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  setTimeout(tryInit, 2500);

  function tryInit() {
    if (injected) return;
    const hasInput = document.querySelector('textarea') || document.querySelector('[contenteditable]');
    if (!hasInput && !document.querySelector('main')) return;
    injected = true;
    observer.disconnect();
    injectUI();
  }

  /* ─── INJECT TOOLBAR + PANEL ─────────────────────────────────────────────── */
  function injectUI() {
    const toolbar = document.createElement('div');
    toolbar.id = 'dse-toolbar';
    toolbar.innerHTML = `
      <button id="dse-pdf-btn" title="Export chat as PDF">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
          <polyline points="14 2 14 8 20 8"/>
          <line x1="16" y1="13" x2="8" y2="13"/>
          <line x1="16" y1="17" x2="8" y2="17"/>
          <polyline points="10 9 9 9 8 9"/>
        </svg>
        Export PDF
      </button>
      <button id="dse-map-btn" title="Conversation mind map">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="3"/><circle cx="4" cy="6" r="2"/>
          <circle cx="20" cy="6" r="2"/><circle cx="4" cy="18" r="2"/>
          <circle cx="20" cy="18" r="2"/>
          <line x1="6" y1="6" x2="9" y2="11"/><line x1="18" y1="6" x2="15" y2="11"/>
          <line x1="6" y1="18" x2="9" y2="13"/><line x1="18" y1="18" x2="15" y2="13"/>
        </svg>
        Mind Map
      </button>
    `;
    document.body.appendChild(toolbar);
    document.getElementById('dse-pdf-btn').addEventListener('click', exportPDF);
    document.getElementById('dse-map-btn').addEventListener('click', toggleMindMap);

    const panel = document.createElement('div');
    panel.id = 'dse-panel';
    panel.innerHTML = `
      <div id="dse-panel-header">
        <span id="dse-panel-title">Conversation Map</span>
        <div style="display:flex;gap:8px;align-items:center">
          <span id="dse-panel-count"></span>
          <button id="dse-panel-close">✕</button>
        </div>
      </div>
      <div id="dse-panel-body">
        <div id="dse-mindmap-container"></div>
      </div>
    `;
    document.body.appendChild(panel);
    document.getElementById('dse-panel-close').addEventListener('click', closeMindMap);
  }

  /* ══════════════════════════════════════════════════════════════════════════
     MATH HANDLING
     Strategy: DeepSeek already renders math via KaTeX. We copy the rendered
     .katex-html spans directly (removing the duplicate .katex-mathml MathML).
     The print window loads KaTeX CSS so glyphs render correctly.
     No LaTeX re-parsing needed = no double-dollar sign issues.
  ══════════════════════════════════════════════════════════════════════════ */

  /**
   * Clean a cloned element for export:
   * - Remove .katex-mathml (duplicate MathML, not needed for display)
   * - Remove interactive elements (buttons, copy icons, feedback)
   * - Keep .katex-html intact — this is what gets rendered in the print window
   */
  function prepareCloneForExport(clone) {
    // Remove MathML duplicates (screen reader only, causes duplication in text)
    clone.querySelectorAll('.katex-mathml').forEach(e => e.remove());

    // Remove UI chrome, but preserve anything inside KaTeX/math blocks
    clone.querySelectorAll([
      'button',
      'svg',
      'time',
      '[aria-hidden="true"]',
      '[class*="action-bar"]',
      '[class*="copy-btn"]',
      '[class*="copy-button"]',
      '[class*="feedback"]',
      '[class*="like"]',
      '[class*="dislike"]',
      '[class*="share"]',
      '[class*="regenerate"]'
    ].join(',')).forEach(e => {
      // Don't remove if inside a math/KaTeX container
      if (!e.closest('.katex') && !e.closest('.katex-display') && !e.closest('math') && !e.closest('[class*="math"]') && !e.closest('[class*="katex"]')) {
        e.remove();
      }
    });

    // Remove code block headers (containing language name, "Copy", "Download", etc.)
    clone.querySelectorAll('pre').forEach(pre => {
      const prev = pre.previousElementSibling;
      if (prev && (
        prev.className.toLowerCase().includes('header') ||
        prev.className.toLowerCase().includes('action') ||
        prev.className.toLowerCase().includes('title') ||
        prev.className.toLowerCase().includes('code') ||
        prev.querySelector('button') ||
        /\b(copy|download)\b/i.test(prev.innerText)
      )) {
        prev.remove();
      }
    });

    return clone;
  }

  /**
   * Get clean plain text from element (for dedup/mind map/preview).
   * For math: extract the LaTeX from the MathML annotation tag.
   */
  function getCleanText(el) {
    const clone = el.cloneNode(true);

    // Replace katex elements with their LaTeX source for text representation
    clone.querySelectorAll('.katex').forEach(katexEl => {
      const annotation = katexEl.querySelector('annotation[encoding="application/x-tex"]');
      if (annotation) {
        const latex = annotation.textContent.trim();
        const isDisplay = katexEl.closest('.katex-display') !== null;
        const span = document.createElement('span');
        span.textContent = isDisplay ? ` [MATH: ${latex}] ` : ` $${latex}$ `;
        katexEl.parentNode.replaceChild(span, katexEl);
      }
    });

    clone.querySelectorAll('button, svg, time, [aria-hidden="true"]').forEach(e => {
      // Don't remove if inside a math/KaTeX container
      if (!e.closest('.katex') && !e.closest('.katex-display') && !e.closest('math') && !e.closest('[class*="math"]') && !e.closest('[class*="katex"]')) {
        e.remove();
      }
    });
    return (clone.innerText || clone.textContent || '').trim().replace(/\n{3,}/g, '\n\n');
  }

  /**
   * Extract the formatted HTML content of a message for the PDF.
   * For assistant: grab .ds-markdown content with full KaTeX HTML preserved.
   * For user: grab the inner text content (user messages are plain text / simple markdown).
   */
  function getMessageHTML(el, role) {
    const clone = el.cloneNode(true);
    prepareCloneForExport(clone);

    if (role === 'user') {
      // User messages are plain text. Try to find the text container.
      // DeepSeek renders user messages in a simple div, not with ds-markdown.
      const userTextEl = clone.querySelector('[class*="user-message"]') ||
                         clone.querySelector('[class*="human"]') ||
                         clone.querySelector('p') ||
                         clone;

      // Get text and apply light markdown formatting
      const rawText = (userTextEl.innerText || userTextEl.textContent || '').trim();
      return textToSafeHTML(rawText);
    }

    // ASSISTANT message
    let html = '';

    // Thinking/reasoning box
    const thinkEl = clone.querySelector('.ds-think-content') ||
                    clone.querySelector('[class*="think-content"]') ||
                    clone.querySelector('[class*="thinking"]');
    if (thinkEl) {
      html += `<div class="dse-think-box">
        <div class="dse-think-header">Thought Process</div>
        <div class="dse-think-body">${thinkEl.innerHTML}</div>
      </div>`;
      thinkEl.remove(); // avoid duplicating in main content
    }

    // Main markdown content - preserve KaTeX HTML, code blocks, tables etc.
    const markdownEl = clone.querySelector('.ds-markdown') ||
                       clone.querySelector('[class*="markdown"]') ||
                       clone.querySelector('[class*="answer"]') ||
                       clone.querySelector('[class*="content"]');
    if (markdownEl) {
      html += markdownEl.innerHTML;
    } else {
      html += clone.innerHTML;
    }

    return html;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     SCROLL CONTAINER & VIRTUALIZATION
  ══════════════════════════════════════════════════════════════════════════ */

  function findScrollParent(el) {
    let p = el;
    for (let i = 0; i < 30 && p; i++) {
      const st = window.getComputedStyle(p);
      const oy = st.overflowY;
      if ((oy === 'auto' || oy === 'scroll' || oy === 'overlay') && p.scrollHeight > p.clientHeight + 2) {
        return p;
      }
      p = p.parentElement;
    }
    return null;
  }

  function getScrollContainer() {
    const messageEl = Array.from(document.querySelectorAll('.ds-markdown, [class*="markdown"], [class*="message"]'))
                           .find(el => el.offsetHeight > 0);
    if (messageEl) {
      const parent = findScrollParent(messageEl);
      if (parent && parent.offsetHeight > 0) return parent;
    }
    return findChatList();
  }

  function findChatList() {
    const scrollables = Array.from(document.querySelectorAll('div')).filter(el => {
      const cs = window.getComputedStyle(el);
      return (cs.overflowY === 'auto' || cs.overflowY === 'scroll') &&
             el.scrollHeight > 300 &&
             el.offsetHeight > 0 &&
             el.children.length >= 2;
    });
    scrollables.sort((a, b) => b.children.length - a.children.length);
    for (const el of scrollables) {
      const textChildren = Array.from(el.children).filter(c => (c.innerText || '').trim().length > 5);
      if (textChildren.length >= 1) return el;
    }
    return null;
  }

  /* ══════════════════════════════════════════════════════════════════════════
     MESSAGE DETECTION
  ══════════════════════════════════════════════════════════════════════════ */

  function getMessageElements(container) {
    const root = container || document;
    // 1. Try virtual list
    const listContainer = root.querySelector('.ds-virtual-list-visible-items') ||
                          root.querySelector('[class*="virtual-list"]');
    if (listContainer) {
      const items = Array.from(listContainer.children).filter(el => el.offsetHeight > 0);
      if (items.length > 0) return items;
    }

    // 2. Common message selectors
    const selectors = [
      '.ds-message',
      '[class*="message-row"]',
      '[class*="message_row"]',
      '[class*="MessageRow"]',
      '[class*="chat-message"]',
      '[data-testid*="message"]',
      '[role="listitem"]'
    ];
    for (const selector of selectors) {
      const found = root.querySelectorAll(selector);
      const visibleFound = Array.from(found).filter(el => el.offsetHeight > 0);
      if (visibleFound.length > 0) return visibleFound;
    }

    // 3. Structural heuristic: find divs that look like message containers
    const allDivs = Array.from(root.querySelectorAll('div, article, section'));
    return allDivs.filter(el => {
      if (el.offsetHeight === 0) return false;
      const text = (el.innerText || '').trim();
      if (text.length < 5 || text.length > 10000) return false;
      const divChildren = el.querySelectorAll(':scope > div').length;
      if (divChildren > 8) return false;
      return true;
    });
  }

  function determineRole(el, container) {
    const text = (el.innerText || '').trim();
    if (!text) return null;

    // 1. Explicit class/attr hints
    const cls = (el.className || '').toLowerCase();
    const id = (el.id || '').toLowerCase();
    const testid = (el.getAttribute('data-testid') || '').toLowerCase();
    const aria = (el.getAttribute('aria-label') || '').toLowerCase();
    const combined = cls + ' ' + id + ' ' + testid + ' ' + aria;

    if (/\b(user|human|you)\b/.test(combined)) return 'user';
    if (/\b(assistant|ai|bot|deepseek|model|answer|response)\b/.test(combined)) return 'assistant';

    // DeepSeek-specific obfuscated class prefixes (current version)
    if (el.querySelector('[class*="fa81"]') || cls.includes('fa81')) return 'user';
    if (el.querySelector('[class*="f9bf7997"]') || cls.includes('f9bf7997')) return 'assistant';

    // 2. Presence of assistant-only UI elements
    if (el.querySelector('.ds-markdown') ||
        el.querySelector('.ds-think-content') ||
        el.querySelector('[class*="think"]') ||
        el.querySelector('[class*="markdown"]')) {
      return 'assistant';
    }

    // 3. CSS alignment (user messages are typically right-aligned on DeepSeek)
    const cs = window.getComputedStyle(el);
    if (cs.textAlign === 'right' ||
        cs.alignSelf === 'flex-end' ||
        cs.justifyContent === 'flex-end' ||
        cs.marginLeft === 'auto') {
      return 'user';
    }

    // 4. Parent alignment
    const parent = el.parentElement;
    if (parent) {
      const ps = window.getComputedStyle(parent);
      if (ps.justifyContent === 'flex-end' ||
          ps.flexDirection === 'row-reverse' ||
          ps.alignItems === 'flex-end') {
        return 'user';
      }
    }

    // 5. Horizontal position of children (extremely robust layout fallback)
    const children = Array.from(el.querySelectorAll('div, span, p')).filter(c => c.offsetWidth > 0);
    const pRect = el.getBoundingClientRect();
    if (pRect.width > 0) {
      for (const child of children) {
        const r = child.getBoundingClientRect();
        if (r.width > 0 && r.width < pRect.width * 0.85) {
          const leftDist = r.left - pRect.left;
          const rightDist = pRect.right - r.right;
          if (rightDist < leftDist && rightDist < 60) {
            return 'user';
          }
        }
      }
    }

    // 6. Horizontal position heuristic
    if (container) {
      const rect = el.getBoundingClientRect();
      const cRect = container.getBoundingClientRect();
      if (rect.width > 0 && cRect.width > 0 && rect.width < cRect.width * 0.85) {
        if ((cRect.right - rect.right) < (rect.left - cRect.left)) return 'user';
        return 'assistant';
      }
    }

    return 'assistant';
  }

  /* ══════════════════════════════════════════════════════════════════════════
     SCRAPING
  ══════════════════════════════════════════════════════════════════════════ */

  function scrapeMessageElements(container) {
    const messages = [];
    const elements = getMessageElements(container);

    elements.forEach(el => {
      const role = determineRole(el, container);
      if (role) {
        messages.push({ role, el });
      }
    });

    return messages;
  }

  function getCurrentVisibleIndices(container) {
    const elements = getMessageElements(container);
    const indices = [];
    elements.forEach(el => {
      const idx = tryGetMessageOrdinal(el);
      if (idx !== null) indices.push(idx);
    });
    return indices;
  }

  function tryGetMessageOrdinal(node) {
    if (!node || node.nodeType !== 1) return null;
    const dataIdx = node.getAttribute('data-index');
    if (dataIdx != null && dataIdx !== '' && /^\d+$/.test(dataIdx)) return parseInt(dataIdx, 10);
    const withData = node.querySelector('[data-index]');
    if (withData) {
      const v = withData.getAttribute('data-index');
      if (v != null && /^\d+$/.test(v)) return parseInt(v, 10);
    }
    const fiberKey = Object.keys(node).find(k => k.startsWith('__reactFiber$'));
    if (!fiberKey) return null;
    let fiber = node[fiberKey];
    for (let depth = 0; depth < 80 && fiber; depth++) {
      const mp = fiber.memoizedProps;
      if (mp && typeof mp === 'object') {
        for (const k of ['index', 'messageIndex', 'msgIndex', 'order']) {
          const v = mp[k];
          if (typeof v === 'number' && Number.isFinite(v)) return v;
        }
      }
      fiber = fiber.return;
    }
    return null;
  }

  function hashString(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = ((h << 5) - h + s.charCodeAt(i)) | 0;
    return String(h);
  }

  function adjustRolesSequence(messages) {
    if (messages.length === 0) return messages;

    // First message must be user
    if (messages[0] && messages[0].role !== 'user') {
      messages[0].role = 'user';
      messages[0].html = getMessageHTML(messages[0].el, 'user');
    }

    for (let i = 1; i < messages.length; i++) {
      const prev = messages[i - 1].role;
      const curr = messages[i].role;

      if (curr === prev) {
        const el = messages[i].el;
        const hasAsstFeatures = el && (
          el.querySelector('.ds-markdown') ||
          el.querySelector('.ds-think-content') ||
          el.querySelector('[class*="think"]') ||
          el.querySelector('[class*="markdown"]')
        );
        const newRole = hasAsstFeatures ? 'assistant' : (prev === 'user' ? 'assistant' : 'user');
        if (messages[i].role !== newRole) {
          messages[i].role = newRole;
          messages[i].html = getMessageHTML(messages[i].el, newRole);
        }
      }
    }
    return messages;
  }

  async function sweepAndScrapeMessages() {
    const container = getScrollContainer();
    if (!container) {
      console.warn('DSE: No scroll container found. Scraping visible DOM only.');
      const visible = scrapeMessageElements(null);
      const messages = visible.map(item => {
        return {
          role: item.role,
          text: getCleanText(item.el),
          html: getMessageHTML(item.el, item.role),
          el: item.el
        };
      });
      return adjustRolesSequence(messages);
    }

    showSweepNotice();

    const originalScrollTop = container.scrollTop;
    const messagesMap = new Map();

    // Scroll to top first
    container.scrollTop = 0;
    await delay(400);

    let lastScrollTop = -1;
    let iterations = 0;
    const maxIterations = 1000; // Increased to support extremely long chats

    // Keep track of indices we have already seen to detect rendering of new elements
    let lastIndices = new Set();

    while (Math.abs(container.scrollTop - lastScrollTop) > 1 && iterations < maxIterations) {
      lastScrollTop = container.scrollTop;
      iterations++;

      // Scrape current visible message elements (no DOM clones yet)
      const visible = scrapeMessageElements(container);
      visible.forEach(item => {
        let index = tryGetMessageOrdinal(item.el);
        let key;
        if (index !== null) {
          key = String(index);
        } else {
          const textSnippet = (item.el.innerText || '').slice(0, 80);
          key = `hash_${hashString(textSnippet)}`;
        }

        if (!messagesMap.has(key)) {
          // Only perform heavy DOM cloning and text/HTML extraction ONCE per unique message
          const text = getCleanText(item.el);
          const html = getMessageHTML(item.el, item.role);
          messagesMap.set(key, {
            role: item.role,
            text,
            html,
            ordinal: index,
            discoveryOrder: messagesMap.size,
            el: item.el
          });
        }

        if (index !== null) {
          lastIndices.add(index);
        }
      });

      // Scroll down by 60% of the visible client height
      container.scrollTop += container.clientHeight * 0.6;

      // Dynamic wait: wait for the DOM virtual list to render new indices
      const startWait = Date.now();
      let hasNewData = false;
      while (Date.now() - startWait < 500) { // Max wait 500ms
        const currentVisibleIndices = getCurrentVisibleIndices(container);
        const containsNew = currentVisibleIndices.some(idx => !lastIndices.has(idx));
        if (containsNew) {
          hasNewData = true;
          break;
        }
        await delay(30); // Poll every 30ms
      }

      // If no new data was rendered (or we reached the bottom), still wait a tiny bit to be safe
      if (!hasNewData) {
        await delay(100);
      }
    }

    // Final pass at bottom
    container.scrollTop = container.scrollHeight;
    await delay(300);
    scrapeMessageElements(container).forEach(item => {
      let index = tryGetMessageOrdinal(item.el);
      let key;
      if (index !== null) {
        key = String(index);
      } else {
        const textSnippet = (item.el.innerText || '').slice(0, 80);
        key = `hash_${hashString(textSnippet)}`;
      }

      if (!messagesMap.has(key)) {
        const text = getCleanText(item.el);
        const html = getMessageHTML(item.el, item.role);
        messagesMap.set(key, {
          role: item.role,
          text,
          html,
          ordinal: index,
          discoveryOrder: messagesMap.size,
          el: item.el
        });
      }
    });

    container.scrollTop = originalScrollTop;
    hideSweepNotice();

    return adjustRolesSequence(Array.from(messagesMap.values()).sort((a, b) => {
      if (a.ordinal !== null && b.ordinal !== null) return a.ordinal - b.ordinal;
      return a.discoveryOrder - b.discoveryOrder;
    }));
  }

  function showSweepNotice() {
    let el = document.getElementById('dse-sweep-notice');
    if (!el) {
      el = document.createElement('div');
      el.id = 'dse-sweep-notice';
      el.innerHTML = `<div class="spinner"></div><span>Exporting... Gathering all messages</span>`;
      document.body.appendChild(el);
    }
    el.offsetHeight;
    el.classList.add('visible');
  }

  function hideSweepNotice() {
    const el = document.getElementById('dse-sweep-notice');
    if (el) el.classList.remove('visible');
  }

  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /* ══════════════════════════════════════════════════════════════════════════
     EXPORT PDF
     Key insight: DeepSeek already renders math via KaTeX. We DON'T need to
     re-render LaTeX. We just:
     1. Remove .katex-mathml (duplicate MathML for screen readers)
     2. Keep .katex-html (the visually-rendered spans with the actual glyphs)
     3. Load KaTeX CSS in the popup so the font glyphs display correctly
     This produces pixel-perfect math rendering without any re-parsing.
  ══════════════════════════════════════════════════════════════════════════ */

  async function exportPDF() {
    showSweepNotice();

    try {
      const messages = await sweepAndScrapeMessages();

      if (messages.length === 0) {
        alert('DeepSeek Exporter: No messages detected. Please make sure a chat is open.');
        hideSweepNotice();
        return;
      }

      const printWin = window.open('', '_blank', 'width=950,height=750,scrollbars=yes,resizable=yes');
      if (!printWin) {
        alert('DeepSeek Exporter: Please allow popups for this site, then try again.');
        hideSweepNotice();
        return;
      }

      const title = document.title.replace(/\s*[-|]\s*DeepSeek.*/i, '').trim() || 'DeepSeek Chat';
      const date = new Date().toLocaleString('en-US', {
        year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
      });

      let questionCount = 0;
      const msgHTML = messages.map((m, idx) => {
        const isUser = m.role === 'user';
        const html = m.html || escapeHTML(m.text);

        let label = '';
        if (isUser) {
          questionCount++;
          label = `Question ${questionCount}`;
        } else {
          label = `Answer`;
        }

        return `
          <div class="msg ${isUser ? 'msg-user' : 'msg-asst'}">
            <div class="msg-label">${label}</div>
            <div class="msg-body">${html}</div>
          </div>`;
      }).join('\n');

      // We use KaTeX CSS only (no KaTeX JS) because the math is already rendered as HTML spans.
      // KaTeX CSS provides the fonts/glyphs needed to display the pre-rendered math correctly.
      const docHTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHTML(title)}</title>
<!-- KaTeX CSS: needed to render already-extracted KaTeX HTML spans correctly -->
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css" crossorigin="anonymous">
<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  body {
    font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif;
    font-size: 17px;
    line-height: 1.75;
    color: #1a1a2e;
    background: #ffffff;
  }

  .page-header {
    padding: 32px 52px 22px;
    border-bottom: 2px solid #e2e8f0;
    margin-bottom: 32px;
  }
  .page-header h1 {
    font-size: 22px;
    font-weight: 700;
    color: #0f172a;
    margin-bottom: 6px;
    letter-spacing: -0.3px;
  }
  .page-header p { font-size: 12px; color: #64748b; }

  .chat-body { padding: 0 52px 60px; }

  /* ── Message wrapper ── */
  .msg {
    margin-bottom: 28px;
    page-break-inside: avoid;
    break-inside: avoid;
  }

  /* ── Question label ── */
  .msg-label {
    display: inline-block;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.8px;
    text-transform: uppercase;
    padding: 3px 10px;
    border-radius: 4px;
    margin-bottom: 7px;
  }
  .msg-user .msg-label {
    background: rgba(37, 99, 235, 0.1);
    color: #2563eb;
    border: 1px solid rgba(37, 99, 235, 0.25);
  }
  .msg-asst .msg-label {
    background: rgba(16, 185, 129, 0.1);
    color: #059669;
    border: 1px solid rgba(16, 185, 129, 0.25);
  }

  /* ── Message body boxes ── */
  .msg-body {
    padding: 18px 22px;
    border-radius: 10px;
    border: 1px solid;
    position: relative;
  }

  /* USER — soft transparent blue box, vibrant left accent, modern font */
  .msg-user .msg-body {
    background: rgba(37, 99, 235, 0.05);
    border-color: rgba(37, 99, 235, 0.18);
    border-left: 4px solid rgba(37, 99, 235, 0.75);
    font-family: inherit;
    font-size: 17.5px;
    color: #1e3a8a;
  }

  /* ASSISTANT — soft transparent emerald/teal box, vibrant left accent */
  .msg-asst .msg-body {
    background: rgba(16, 185, 129, 0.04);
    border-color: rgba(16, 185, 129, 0.18);
    border-left: 4px solid rgba(16, 185, 129, 0.75);
    font-size: 17px;
    color: #0f172a;
  }

  /* ── Thought process box — soft transparent amber box, vibrant left accent ── */
  .dse-think-box {
    background: rgba(245, 158, 11, 0.05);
    border: 1px solid rgba(245, 158, 11, 0.18);
    border-left: 3px solid rgba(245, 158, 11, 0.75);
    padding: 12px 16px;
    margin-bottom: 16px;
    border-radius: 6px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  .dse-think-header {
    font-size: 10px;
    font-weight: 700;
    color: #d97706;
    margin-bottom: 8px;
    text-transform: uppercase;
    letter-spacing: 0.8px;
  }
  .dse-think-body {
    font-size: 13px;
    color: #78350f;
    line-height: 1.65;
  }

  /* ── Code blocks ── */
  pre {
    background: rgba(15, 23, 42, 0.92);
    color: #e2e8f0;
    padding: 16px 18px;
    border-radius: 8px;
    font-size: 14.5px;
    font-family: 'Consolas', 'Cascadia Code', 'Courier New', monospace;
    white-space: pre-wrap;
    word-break: break-all;
    margin: 12px 0;
    page-break-inside: avoid;
    break-inside: avoid;
    line-height: 1.6;
  }
  code:not(pre code) {
    background: #f1f5f9;
    color: #1e293b;
    padding: 2px 7px;
    border-radius: 4px;
    font-family: 'Consolas', 'Cascadia Code', 'Courier New', monospace;
    font-size: 14.5px;
    border: 1px solid #e2e8f0;
  }

  /* ── KaTeX math ── */
  .katex-display {
    margin: 1.4em 0 !important;
    overflow-x: auto;
    overflow-y: hidden;
    page-break-inside: avoid;
    break-inside: avoid;
    text-align: center;
  }
  .katex {
    font-size: 1.08em;
  }
  /* Ensure katex html renders, not just empty spans */
  .katex-html { display: inline; }

  /* ── Typography ── */
  strong { font-weight: 600; }
  em { font-style: italic; }
  h1, h2, h3, h4, h5 {
    font-weight: 700;
    color: #0f172a;
    margin: 22px 0 12px;
    line-height: 1.4;
  }
  h1 { font-size: 25px; }
  h2 { font-size: 21px; }
  h3 { font-size: 19px; }
  h4 { font-size: 17px; }
  h5 { font-size: 16px; }
  p { margin-bottom: 10px; }
  ul, ol { margin: 8px 0 10px 24px; }
  li { margin-bottom: 4px; }
  blockquote {
    border-left: 3px solid #cbd5e1;
    padding: 4px 14px;
    color: #64748b;
    margin: 8px 0;
    font-style: italic;
  }
  hr { border: none; border-top: 1px solid #e5e7eb; margin: 18px 0; }

  /* ── Tables ── */
  table {
    border-collapse: collapse;
    width: 100%;
    margin: 12px 0;
    font-size: 15.5px;
    page-break-inside: avoid;
    break-inside: avoid;
  }
  th {
    background: #f1f5f9;
    font-weight: 600;
    color: #1e293b;
  }
  th, td {
    border: 1px solid #e2e8f0;
    padding: 8px 14px;
    text-align: left;
    vertical-align: top;
  }
  tr:nth-child(even) td { background: #f8fafc; }

  /* ── Print settings ── */
  @page {
    margin: 2cm 2.2cm;
    size: A4;
  }
  @media print {
    .no-print { display: none !important; }
    body { font-size: 16.5px; }
    pre { font-size: 14px; }
    code:not(pre code) { font-size: 14px; }
    .page-header { padding: 0 0 16px; }
    .chat-body { padding: 0; }
  }
</style>
</head>
<body>
<div class="page-header">
  <h1>${escapeHTML(title)}</h1>
  <p>Exported on ${date} &nbsp;·&nbsp; ${messages.length} messages &nbsp;·&nbsp; ${questionCount} questions &nbsp;·&nbsp; DeepSeek Chat Exporter</p>
</div>
<div class="chat-body">
${msgHTML}
</div>
<script>
  // Wait for KaTeX CSS font to load, then print
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(function() {
      setTimeout(function() { window.print(); }, 600);
    });
  } else {
    setTimeout(function() { window.print(); }, 1200);
  }
<\/script>
</body>
</html>`;

      printWin.document.write(docHTML);
      printWin.document.close();

    } catch (err) {
      console.error('DeepSeek Exporter error:', err);
      alert('DeepSeek Exporter: An error occurred during export. Check the console for details.');
    } finally {
      hideSweepNotice();
    }
  }

  /* ══════════════════════════════════════════════════════════════════════════
     TEXT → SAFE HTML (for plain-text user messages)
  ══════════════════════════════════════════════════════════════════════════ */

  function textToSafeHTML(text) {
    let s = escapeHTML(text);

    // Fenced code blocks
    s = s.replace(/```[\w]*\n?([\s\S]*?)```/g, (_, code) => `<pre>${code.trim()}</pre>`);

    // Inline code
    s = s.replace(/`([^`\n]+)`/g, '<code>$1</code>');

    // Bold
    s = s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/__(.+?)__/g, '<strong>$1</strong>');

    // Italic
    s = s.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    s = s.replace(/_([^_\n]+)_/g, '<em>$1</em>');

    // Headings
    s = s.replace(/^### (.+)$/gm, '<h3>$1</h3>');
    s = s.replace(/^## (.+)$/gm, '<h2>$1</h2>');
    s = s.replace(/^# (.+)$/gm, '<h1>$1</h1>');

    // Blockquotes
    s = s.replace(/^&gt; (.+)$/gm, '<blockquote>$1</blockquote>');

    // HR
    s = s.replace(/^---+$/gm, '<hr>');

    // Unordered lists
    s = s.replace(/^[*\-] (.+)$/gm, '<li>$1</li>');
    s = s.replace(/(<li>.*<\/li>\n?)+/g, m => `<ul>${m}</ul>`);

    // Ordered lists
    s = s.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

    // Paragraphs
    s = s.split(/\n\n+/).map(para => {
      para = para.trim();
      if (!para) return '';
      if (para.startsWith('<')) return para;
      return `<p>${para.replace(/\n/g, '<br>')}</p>`;
    }).filter(Boolean).join('\n');

    return s || `<p>${escapeHTML(text)}</p>`;
  }

  function escapeHTML(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ══════════════════════════════════════════════════════════════════════════
     MIND MAP
  ══════════════════════════════════════════════════════════════════════════ */
  let panelOpen = false;

  function toggleMindMap() {
    panelOpen ? closeMindMap() : openMindMap();
  }

  function closeMindMap() {
    const panel = document.getElementById('dse-panel');
    if (panel) panel.classList.remove('open');
    panelOpen = false;
  }

  async function openMindMap() {
    const panel = document.getElementById('dse-panel');
    if (!panel) return;
    panel.classList.add('open');
    panelOpen = true;

    const container = document.getElementById('dse-mindmap-container');
    container.innerHTML = `
      <div class="dse-loading" style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:40px;color:#64748b;">
        <div class="spinner" style="width:24px;height:24px;border:2px solid #cbd5e1;border-top-color:#3b82f6;border-radius:50%;animation:dse-spin 0.8s linear infinite;margin-bottom:12px;"></div>
        <span>Generating Mind Map...</span>
      </div>
    `;

    try {
      const allMessages = await sweepAndScrapeMessages();
      const questions = allMessages.filter(m => m.role === 'user');

      const countEl = document.getElementById('dse-panel-count');
      countEl.textContent = questions.length
        ? `${questions.length} question${questions.length !== 1 ? 's' : ''}`
        : '';

      container.innerHTML = '';
      if (questions.length === 0) {
        container.innerHTML = `
          <div class="dse-empty">
            <div style="font-size:32px;margin-bottom:12px">🔍</div>
            <strong>No messages detected</strong><br><br>
            Please scroll the chat or refresh the page and try again.
          </div>`;
      } else {
        container.appendChild(buildMindMapSVG(questions, allMessages));
      }
    } catch (err) {
      console.error(err);
      container.innerHTML = `<div class="dse-empty" style="color:#ef4444;">Failed to load conversation map.</div>`;
    }
  }

  /* ── Build the SVG mind map ─────────────────────────────────────────────── */
  /* Helper to check if a question copies from a previous message */
  function hasSharedPhrase(qText, mText) {
    const cleanQ = qText.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    const cleanM = mText.toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    if (cleanQ.length < 20 || cleanM.length < 20) return false;

    // Sliding window of 20 characters
    for (let i = 0; i <= cleanQ.length - 20; i += 5) {
      const chunk = cleanQ.slice(i, i + 20);
      if (cleanM.includes(chunk)) {
        return true;
      }
    }
    return false;
  }

  /* Helper to check word-based similarity between two lines/sentences */
  function checkLineSimilarity(line1, line2) {
    const words1 = line1.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 2);
    const words2 = line2.toLowerCase().replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(w => w.length > 2);
    if (words1.length < 3 || words2.length < 3) return false;

    const set2 = new Set(words2);
    let common = 0;
    words1.forEach(w => {
      if (set2.has(w)) common++;
    });

    const overlap = common / Math.min(words1.length, words2.length);
    return overlap >= 0.6; // 60% overlap of core words
  }

  /* Helper to check if two messages share any similar line or sentence */
  function areMessagesSimilar(qText, mText) {
    if (hasSharedPhrase(qText, mText)) return true;

    const qLines = qText.split(/[.?!]|\n/).map(s => s.trim()).filter(s => s.length >= 15);
    const mLines = mText.split(/[.?!]|\n/).map(s => s.trim()).filter(s => s.length >= 15);

    for (const qL of qLines) {
      for (const mL of mLines) {
        if (checkLineSimilarity(qL, mL)) {
          return true;
        }
      }
    }
    return false;
  }

  /* ── Build the SVG mind map ─────────────────────────────────────────────── */
  function buildMindMapSVG(questions, allMessages) {
    const ns = 'http://www.w3.org/2000/svg';
    const W = 420, NODE_W = 360, NODE_H = 58, GAP = 18;
    const PTOP = 60, ROOT_H = 46, CX = W / 2, NX = (W - NODE_W) / 2;
    const totalH = PTOP + ROOT_H + 24 + questions.length * (NODE_H + GAP) + 40;

    // Initialize tree structure fields on questions
    questions.forEach((q, idx) => {
      q.index = idx;
      q.parentIdx = null;
      q.children = [];
      q.depth = 0;
    });

    // Determine parent relationships based on copied text or line similarity
    for (let k = 1; k < questions.length; k++) {
      const q = questions[k];
      const qAllIdx = allMessages.findIndex(m => m === q);
      let foundParent = false;

      // Look backwards through all previous messages in the conversation
      for (let i = qAllIdx - 1; i >= 0; i--) {
        const m = allMessages[i];
        if (areMessagesSimilar(q.text, m.text)) {
          let parentQ = null;
          if (m.role === 'user') {
            parentQ = m;
          } else {
            // Find the user message that this assistant message responded to
            for (let j = i - 1; j >= 0; j--) {
              if (allMessages[j].role === 'user') {
                parentQ = allMessages[j];
                break;
              }
            }
          }

          if (parentQ) {
            const parentIdx = questions.findIndex(x => x === parentQ);
            if (parentIdx !== -1 && parentIdx < k) {
              q.parentIdx = parentIdx;
              questions[parentIdx].children.push(k);
              foundParent = true;
              break;
            }
          }
        }
      }

      // No default linear fallback: if not matched, it remains a root depth-0 node (a new question thread)
    }

    // Compute depths recursively
    function computeDepth(idx, currentDepth) {
      questions[idx].depth = currentDepth;
      questions[idx].children.forEach(childIdx => {
        computeDepth(childIdx, currentDepth + 1);
      });
    }

    questions.forEach((q, idx) => {
      if (q.parentIdx === null) {
        computeDepth(idx, 0);
      }
    });

    // Visual ordering: pre-order traversal
    const orderedIndices = [];
    function traverse(idx) {
      orderedIndices.push(idx);
      questions[idx].children.forEach(childIdx => {
        traverse(childIdx);
      });
    }

    questions.forEach((q, idx) => {
      if (q.parentIdx === null) {
        traverse(idx);
      }
    });

    // Position calculation
    orderedIndices.forEach((qIdx, i) => {
      const q = questions[qIdx];
      const depth = q.depth;
      const nodeY = PTOP + ROOT_H + 24 + i * (NODE_H + GAP);

      const indent = Math.min(depth + 1, 5) * 20; // depth 0 starts at 20px, capped at 100px
      q.y = nodeY;
      q.x = NX + indent;
      q.w = NODE_W - indent;
    });

    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '100%');
    svg.setAttribute('viewBox', `0 0 ${W} ${totalH}`);
    svg.style.display = 'block';

    const defs = document.createElementNS(ns, 'defs');
    defs.innerHTML = `
      <marker id="dse-arr" viewBox="0 0 10 10" refX="8" refY="5"
        markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M2 1L8 5L2 9" fill="none" stroke="#cbd5e1"
          stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      </marker>
      <linearGradient id="dse-rg" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#3b82f6"/>
        <stop offset="100%" stop-color="#6366f1"/>
      </linearGradient>`;
    svg.appendChild(defs);

    const rawTitle = document.title.replace(/\s*[-|]\s*DeepSeek.*/i, '').trim() || 'This Conversation';
    const titleText = rawTitle.length > 38 ? rawTitle.slice(0, 38) + '…' : rawTitle;

    // Render Root Node
    const rootG = document.createElementNS(ns, 'g');
    rootG.appendChild(mkRect(ns, NX, PTOP, NODE_W, ROOT_H, 10, 'url(#dse-rg)'));
    rootG.appendChild(mkText(ns, CX, PTOP + ROOT_H / 2, titleText, 'white', 13, 600, 'middle'));
    svg.appendChild(rootG);

    // Draw connection lines first (so they sit behind cards)
    orderedIndices.forEach(qIdx => {
      const q = questions[qIdx];
      if (q.parentIdx !== null) {
        const p = questions[q.parentIdx];
        const conn = document.createElementNS(ns, 'path');
        // Elegant step path from parent's left gutter to child's left edge
        const startX = p.x + 10;
        const startY = p.y + NODE_H;
        const endX = q.x;
        const endY = q.y + NODE_H / 2;
        conn.setAttribute('d', `M ${startX} ${startY} L ${startX} ${endY} L ${endX} ${endY}`);
        conn.setAttribute('fill', 'none');
        conn.setAttribute('stroke', '#cbd5e1');
        conn.setAttribute('stroke-width', '1.5');
        conn.setAttribute('stroke-dasharray', '3 2');
        svg.appendChild(conn);
      } else {
        // Root node to main thread connection
        const conn = document.createElementNS(ns, 'path');
        const startX = NX + 10;
        const startY = PTOP + ROOT_H;
        const endX = q.x;
        const endY = q.y + NODE_H / 2;
        conn.setAttribute('d', `M ${startX} ${startY} L ${startX} ${endY} L ${endX} ${endY}`);
        conn.setAttribute('fill', 'none');
        conn.setAttribute('stroke', '#cbd5e1');
        conn.setAttribute('stroke-width', '1.5');
        conn.setAttribute('stroke-dasharray', '3 2');
        svg.appendChild(conn);
      }
    });

    // Render nodes
    orderedIndices.forEach((qIdx, i) => {
      const q = questions[qIdx];
      const pal = PALETTES[q.index % PALETTES.length];
      const nodeY = q.y;
      const x = q.x;
      const w = q.w;

      const g = document.createElementNS(ns, 'g');
      g.style.cursor = 'pointer';
      g.appendChild(mkRect(ns, x + 2, nodeY + 2, w, NODE_H, 8, 'rgba(0,0,0,0.07)'));
      const card = mkRect(ns, x, nodeY, w, NODE_H, 8, pal.bg);
      card.setAttribute('stroke', pal.stroke);
      card.setAttribute('stroke-width', '1');
      g.appendChild(card);
      g.appendChild(mkRect(ns, x, nodeY, 4, NODE_H, 4, pal.accent));

      const labelEl = mkText(ns, x + 16, nodeY + 15, 'YOU ASKED', pal.accent, 9, 700, 'start');
      labelEl.setAttribute('letter-spacing', '0.5');
      g.appendChild(labelEl);

      // Number badge in top right corner of the card
      const badgeG = document.createElementNS(ns, 'g');
      const circ = document.createElementNS(ns, 'circle');
      circ.setAttribute('cx', x + w - 18);
      circ.setAttribute('cy', nodeY + 15);
      circ.setAttribute('r', '8');
      circ.setAttribute('fill', pal.accent);
      badgeG.appendChild(circ);
      badgeG.appendChild(mkText(ns, x + w - 18, nodeY + 15, String(q.index + 1), 'white', 8, 700, 'middle'));
      g.appendChild(badgeG);

      const qRaw = q.text.replace(/\n+/g, ' ').trim();
      const maxChars = Math.floor((w - 32) / 6.5);
      const qDisp = qRaw.length > maxChars ? qRaw.slice(0, maxChars) + '…' : qRaw;
      g.appendChild(mkText(ns, x + 16, nodeY + NODE_H - 16, qDisp, '#1e293b', 11.5, 500, 'start'));

      g.addEventListener('mouseenter', () => { card.setAttribute('fill', pal.hover); });
      g.addEventListener('mouseleave', () => { card.setAttribute('fill', pal.bg); });
      g.addEventListener('click', () => {
        if (!q.el) return;
        q.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const orig = q.el.style.outline;
        q.el.style.outline = '2px solid ' + pal.accent;
        q.el.style.outlineOffset = '4px';
        setTimeout(() => { q.el.style.outline = orig; }, 1800);
      });

      svg.appendChild(g);

      // Render assistant summary below card if available
      const aIdx = allMessages.findIndex(m => m === q);
      const aMsg = allMessages[aIdx + 1];
      if (aMsg && aMsg.role === 'assistant' && GAP >= 16) {
        const sumRaw = aMsg.text.replace(/\n+/g, ' ').trim();
        const maxSumChars = Math.floor((w - 24) / 6.0);
        const sumDisp = sumRaw.length > maxSumChars ? sumRaw.slice(0, maxSumChars) + '…' : sumRaw;
        const sum = mkText(ns, x + 20, nodeY + NODE_H + 6, '↳ ' + sumDisp, '#64748b', 9.5, 400, 'start');
        sum.setAttribute('font-style', 'italic');
        svg.appendChild(sum);
      }
    });

    return svg;
  }

  function mkRect(ns, x, y, w, h, rx, fill) {
    const r = document.createElementNS(ns, 'rect');
    r.setAttribute('x', x); r.setAttribute('y', y);
    r.setAttribute('width', w); r.setAttribute('height', h);
    r.setAttribute('rx', rx); r.setAttribute('fill', fill);
    return r;
  }

  function mkText(ns, x, y, text, fill, size, weight, anchor) {
    const t = document.createElementNS(ns, 'text');
    t.setAttribute('x', x); t.setAttribute('y', y);
    t.setAttribute('fill', fill);
    t.setAttribute('font-size', size);
    t.setAttribute('font-weight', weight);
    t.setAttribute('font-family', 'system-ui, -apple-system, sans-serif');
    t.setAttribute('text-anchor', anchor || 'middle');
    t.setAttribute('dominant-baseline', 'central');
    t.textContent = text;
    return t;
  }

  const PALETTES = [
    { bg:'#eff6ff', stroke:'#bfdbfe', accent:'#3b82f6', hover:'#dbeafe' },
    { bg:'#f0fdf4', stroke:'#bbf7d0', accent:'#22c55e', hover:'#dcfce7' },
    { bg:'#fff7ed', stroke:'#fed7aa', accent:'#f97316', hover:'#ffedd5' },
    { bg:'#fdf4ff', stroke:'#e9d5ff', accent:'#a855f7', hover:'#f3e8ff' },
    { bg:'#fff1f2', stroke:'#fecdd3', accent:'#f43f5e', hover:'#ffe4e6' },
    { bg:'#ecfdf5', stroke:'#a7f3d0', accent:'#10b981', hover:'#d1fae5' },
    { bg:'#eff6ff', stroke:'#c7d2fe', accent:'#6366f1', hover:'#e0e7ff' },
    { bg:'#fefce8', stroke:'#fde68a', accent:'#eab308', hover:'#fef9c3' },
  ];

})();
