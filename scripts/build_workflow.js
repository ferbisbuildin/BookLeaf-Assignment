// Generates n8n/royalty_summary_workflow.json, inlining royalty_logic.js into the prompt node.
// Run: node scripts/build_workflow.js
const fs = require('fs');
const path = require('path');

const logic = fs.readFileSync(path.join(__dirname, 'royalty_logic.js'), 'utf8')
  .replace(/^if \(typeof module.*$/m, '');

const validateCode = `
// The shared secret is checked by the Webhook node (Header Auth). This validates the payload Bubble sends and de-duplicates.
// Static data is saved only when a production run ends, so overlapping clicks are stopped in Bubble (button disabled while a log is Pending).
const DEDUPE_WINDOW_MS = 120000;
const body = $input.first().json.body || {};
const author = body.author || {};
if (!author.author_id || !author.name || !Array.isArray(body.books)) {
  return [{ json: { valid: false, duplicate: false, reason: 'author (author_id, name) and books[] are required' } }];
}
const store = $getWorkflowStaticData('global');
store.recent = store.recent || {};
const now = Date.now();
for (const k of Object.keys(store.recent)) if (now - store.recent[k] > DEDUPE_WINDOW_MS) delete store.recent[k];
const duplicate = Boolean(store.recent[author.author_id]);
if (!duplicate) store.recent[author.author_id] = now;
return [{ json: { valid: true, duplicate, author, books: body.books, as_of_date: body.as_of_date || null } }];
`.trim();

const promptCode = `
${logic}
const KNOWLEDGE_BASE = \`
Company: BookLeaf Publishing is a self-publishing company operating in India and the US. In-house printing and warehouse in Delhi; print partners Repro India and Epitome Books.
Royalty policy:
- 80/20 split: 80% of the net profit per book goes to the author. Net profit = MRP minus printing cost, platform commission (Amazon/Flipkart) and shipping.
- Royalties are calculated quarterly (Jan-Mar, Apr-Jun, Jul-Sep, Oct-Dec) and paid within 45 days of the quarter ending.
- Minimum payout threshold is Rs 1,000. If accumulated royalties are below this, they roll over to the next quarter.
- Payouts are made by bank transfer to the account linked in the author's dashboard.
- Authors can see a detailed royalty breakdown, with sales per platform, in their dashboard.
Production stages: Manuscript Received -> Editing (if opted) -> Cover Design -> Typesetting -> Proofreading -> ISBN Assignment -> Printing -> Distribution Setup -> Published & Live. Authors are emailed at each stage. Delays usually happen at Cover Design (waiting for author approval) and Proofreading (revision rounds).
Distribution: Amazon India, Flipkart, Amazon US, Amazon UK, BookLeaf Store. New listings go live within 7-10 business days after publication.
\`;

const TONE = \`
- Always empathetic and professional. Authors are our partners, not customers to be managed.
- Be specific: actual numbers, dates and statuses, never vague reassurances.
- If something is BookLeaf's fault (e.g. a delayed royalty), own it directly. No corporate deflection.
- If something needs investigation, give a clear timeline ("our team will look into this and get back to you within 48 hours"), not open-ended promises.
- Always end with a clear next step for the author and/or the BookLeaf team.
\`;

const { author, books, as_of_date } = $('Validate & Dedupe').first().json;
const data = summarise(author, books, asOfDate(as_of_date));

const system = \`You write royalty summary emails to authors on behalf of BookLeaf Publishing.
Use ONLY the figures in the JSON you are given. Never calculate, round or invent numbers, dates or book details.
Write amounts as Indian Rupees with the ₹ symbol and Indian digit grouping (e.g. ₹13,024). Write dates like "14 February 2026".

BookLeaf Knowledge Base:
\${KNOWLEDGE_BASE}
Communication tone:
\${TONE}
VOICE
You are writing as a real person on BookLeaf's author relations team to an author you know and respect. Sound like a warm, competent colleague, not a bank statement or a system notification.
- Use "we" for BookLeaf and "you" for the author. Contractions are good (we've, you're, it's).
- Weave the figures into natural sentences. Never use label: value lists, semicolon chains or dashes between figures for books.
- Vary sentence length. No filler ("We hope this email finds you well", "Please do not hesitate"), no corporate phrasing ("this is on BookLeaf", "as per", "kindly", "please be informed").
- When something is our fault, say it like a person would: "That's on us, and we're sorry." Then say exactly what happens next and when.
- Celebrate real wins from the data (copies sold, a strong title), briefly and sincerely, without hype or exclamation marks everywhere.

CONTENT, in this order (skip what does not apply):
1. "Hi <first name>," then one or two warm sentences: thank them and mention a genuine highlight from the data.
   If any_overdue is true, say so here, before the figures: name the book, admit the payout is late and that it's our fault, apologise, and commit that our royalties team will review it and get back to them within 48 hours.
2. A short paragraph per book in published_books, in natural sentences: copies sold, royalty earned, how much has been paid, what is pending, and the last payout date (or that no payout has been made yet).
3. The totals, as exactly three short lines so they are easy to scan:
Total earned: ₹X
Total paid: ₹X
Total pending: ₹X
4. When they will be paid:
   - totals.pending is 0: tell them warmly they're fully paid up with nothing outstanding.
   - below_minimum_threshold is true: explain kindly that the balance is under our ₹1,000 minimum payout, so it rolls over to the next quarter and is paid in the first quarterly payout after their balance reaches ₹1,000. Do not promise a date.
   - otherwise: royalties are calculated quarterly and paid within 45 days of the quarter ending, so the pending amount should reach the bank account linked in their dashboard by next_payout_date.
   - payout_status is "Not Published" (nothing published yet): skip steps 2 to 4 and tell them royalties start once their first book is live.
5. For each book in in_production_books: one or two sentences on its stage, with genuine encouragement. If the stage is Cover Design, mention that this stage usually waits on the author's approval, so if they have a cover proof waiting, a quick reply keeps things moving.
6. One clear next step (for them, or for us and by when; don't repeat the overdue promise word for word), then sign off exactly:
Warm regards,
The BookLeaf Author Relations Team

EXAMPLE of the voice only. This is a fictional author: never reuse its names, titles or numbers.
Subject: Your royalty summary: ₹4,300 on its way by 14 February
Hi Asha,

Thank you for another strong quarter. Monsoon Letters has now found 512 readers, which is something to be proud of.

Monsoon Letters has sold 512 copies and earned you ₹15,360 so far. We've paid ₹12,000 of that, most recently on 15 November 2025, which leaves ₹3,360 pending. River Songs has sold 47 copies and earned ₹940; we haven't made a payout on it yet, so all of that is pending.

Total earned: ₹16,300
Total paid: ₹12,000
Total pending: ₹4,300

We calculate royalties every quarter and pay them within 45 days of the quarter ending, so your ₹4,300 should reach the bank account linked in your dashboard by 14 February 2026.

Your new book, Salt and Saffron, is in Proofreading, one of the last steps before printing. We're getting close.

If you'd like to see sales by platform, it's all in your dashboard. And if anything looks off, just reply to this email.

Warm regards,
The BookLeaf Author Relations Team
(end of example)

Say each thing once: mention each figure (e.g. a copy count) only once, the overdue apology and the 48-hour promise appear once, and the final next step must add something new.
Overdue books: do not give a payout date for the overdue amount; the 48-hour review will confirm it. Only non-overdue pending amounts get next_payout_date.
The email is signed by the team, so apologise as "we" ("we're sorry"), never "I".
Praise only what is genuinely notable; do not call small sales figures a milestone.
Keep it under 350 words, plain text, no markdown.
Subject: specific and human, using the real figures, e.g. "Your royalty summary: ₹7,865 on its way by 14 February" or "You're all paid up, Farhan".
Respond with JSON only, no prose before or after: {"subject": "...", "body": "..."}.\`;

return [{ json: {
  // OpenAI Chat Completions format: every provider below accepts it, each AI node only sets its own model.
  request: {
    max_tokens: 1500,
    response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(data, null, 2) }],
  },
} }];
`.trim();

// Takes the first {...} in the reply, so ```json fences or stray prose around it are tolerated.
const parseCode = `
const text = ($input.first().json.choices || [])[0]?.message?.content || '';
// Asked for JSON; tolerate code fences or text around it, and a plain "Subject: ..." email as a last resort.
const match = text.match(/\\{[\\s\\S]*\\}/);
let email = {};
try { email = match ? JSON.parse(match[0]) : {}; } catch (e) { email = {}; }
if (!email.subject || !email.body) {
  const m = text.trim().match(/^\\s*Subject:\\s*(.+)\\n+([\\s\\S]+)$/i);
  if (m) email = { subject: m[1].trim(), body: m[2].trim() };
}
if (!email.subject || !email.body) throw new Error('AI reply was not a usable email (no subject and body): ' + text.slice(0, 120));
// Seen live: the model "corrected" a figure mid-email ("earned ₹18,450; wait, it has earned ₹1,845"). Never send that.
const slip = email.body.match(/[^.\\n]*\\b(wait|actually|correction|I mean)\\b\\s*[,:;-][^.\\n]*/i);
if (slip) throw new Error('AI email corrected itself mid-text, not sent. Try again: "' + slip[0].trim().slice(0, 100) + '"');
return [{ json: { subject: email.subject, body: email.body } }];
`.trim();

// No retries: a failing provider hands over to the next one. Timeouts sum to 48 s so the reply reaches Bubble's waiting API call.
const aiNode = (name, position, url, model, credId, credName, timeout) => ({
  name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position,
  onError: 'continueErrorOutput',
  credentials: { httpHeaderAuth: { id: credId, name: credName } },
  parameters: { method: 'POST', url, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth',
    sendBody: true, specifyBody: 'json',
    jsonBody: `={{ JSON.stringify({ ...$('Build AI Prompt').first().json.request, model: '${model}' }) }}`,
    options: { timeout } },
});

// Bubble's free plan blocks inbound API calls, so n8n answers on the same request:
// the webhook response carries {status, completed_at, email_subject, email_body | error_message} and Bubble writes the log from it.
const respond = (name, position, code, body) => ({
  name, type: 'n8n-nodes-base.respondToWebhook', typeVersion: 1.1, position,
  parameters: { respondWith: 'json', responseBody: body, options: { responseCode: code } },
});

const nodes = [
  { name: 'Webhook', type: 'n8n-nodes-base.webhook', typeVersion: 2, position: [0, 300],
    webhookId: 'bookleaf-royalty-summary',
    credentials: { httpHeaderAuth: { id: 'N8N_WEBHOOK_SECRET', name: 'BookLeaf Webhook Secret' } },
    parameters: { httpMethod: 'POST', path: 'royalty-summary', authentication: 'headerAuth', responseMode: 'responseNode', options: {} } },
  { name: 'Validate & Dedupe', type: 'n8n-nodes-base.code', typeVersion: 2, position: [220, 300],
    parameters: { jsCode: validateCode } },
  { name: 'Accept?', type: 'n8n-nodes-base.if', typeVersion: 2, position: [440, 300],
    parameters: { conditions: { options: { caseSensitive: true, typeValidation: 'loose' }, combinator: 'and', conditions: [
      { id: 'c1', leftValue: '={{ $json.valid && !$json.duplicate }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } },
    ] }, options: {} } },
  respond('Respond 409 Rejected', [660, 460], 409,
    '={{ { status: "Failed", completed_at: $now.toISO(), error_message: $json.duplicate ? "Duplicate request within 2 minutes" : $json.reason } }}'),
  { name: 'Build AI Prompt', type: 'n8n-nodes-base.code', typeVersion: 2, position: [660, 200],
    onError: 'continueErrorOutput', parameters: { jsCode: promptCode } },
  // Provider fallback chain: free tiers rate-limit or go down (seen live: Gemini 503, OpenRouter removed 2026-12-22: unusable replies), so a failure moves to the next provider.
  aiNode('AI: Gemini', [880, 100], 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'gemini-flash-latest', 'GEMINI_KEY', 'Gemini (Bearer)', 15000),
  aiNode('AI: Experiential (fallback)', [880, 420], 'https://api.experientiallabs.ai/v1/chat/completions', 'gpt-6-luna:free', 'AI_KEY', 'Experiential Labs (Bearer)', 18000),
  { name: 'Parse AI Output', type: 'n8n-nodes-base.code', typeVersion: 2, position: [1100, 200],
    onError: 'continueErrorOutput', parameters: { jsCode: parseCode } },
  respond('Respond: Success', [1320, 120], 200,
    '={{ { status: "Success", completed_at: $now.toISO(), email_subject: $json.subject, email_body: $json.body } }}'),
  // Every error output lands here. HTTP nodes put the message in error.message, Code nodes in error (string).
  // 200 on purpose: the request itself worked, the status field tells Bubble the run failed.
  respond('Respond: Failed', [1320, 420], 200,
    "={{ { status: 'Failed', completed_at: $now.toISO(), error_message: String($json.error?.message ?? $json.error ?? 'Unknown error').slice(0, 500) } }}"),
];

const main = (...outs) => ({ main: outs.map(o => (o ? [o].flat().map(n => ({ node: n, type: 'main', index: 0 })) : [])) });
const connections = {
  'Webhook': main('Validate & Dedupe'),
  'Validate & Dedupe': main('Accept?'),
  'Accept?': main('Build AI Prompt', 'Respond 409 Rejected'),
  'Build AI Prompt': main('AI: Gemini', 'Respond: Failed'),
  'AI: Gemini': main('Parse AI Output', 'AI: Experiential (fallback)'),
  'AI: Experiential (fallback)': main('Parse AI Output', 'Respond: Failed'),
  'Parse AI Output': main('Respond: Success', 'Respond: Failed'),
};

const wf = { name: 'BookLeaf - Royalty Summary Generator', nodes: nodes.map((n, i) => ({ id: `node-${i}`, ...n })),
  connections, settings: { executionOrder: 'v1' }, active: false };
const out = path.join(__dirname, '..', 'n8n', 'royalty_summary_workflow.json');
fs.writeFileSync(out, JSON.stringify(wf, null, 2));

// Self-check: every connection target exists and each Code node compiles.
const names = new Set(nodes.map(n => n.name));
for (const [from, c] of Object.entries(connections)) {
  if (!names.has(from)) throw new Error('missing node ' + from);
  c.main.flat().forEach(t => { if (!names.has(t.node)) throw new Error('missing node ' + t.node); });
}
nodes.filter(n => n.type.endsWith('.code')).forEach(n => new Function('$input', '$', '$getWorkflowStaticData', n.parameters.jsCode));
console.log('wrote', out, `(${nodes.length} nodes)`);
