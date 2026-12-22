// Runs the workflow's real "Build AI Prompt" node code against the dataset, outside n8n.
// Without a key it only checks the request builds for every author. With a key it calls the model.
// Run: node scripts/test_prompt.js                      (dry run, all authors)
//      node --env-file=.env scripts/test_prompt.js AUTH009      (real call, key from .env)
//      EXPLABS_API_KEY=xpl_... node scripts/test_prompt.js AUTH007 AUTH009   (real calls, chosen authors)
const fs = require('fs');
const path = require('path');
const { authors } = require(process.env.DATASET ? path.resolve(process.env.DATASET) : '../bookleaf_sample_data.json'); // DATASET=other.json to try another file

const wf = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'n8n', 'royalty_summary_workflow.json'), 'utf8'));
const node = name => wf.nodes.find(n => n.name === name);
const promptCode = node('Build AI Prompt').parameters.jsCode;
const parseCode = node('Parse AI Output').parameters.jsCode;
// Same provider order and models as the workflow's fallback chain; keys come from .env.
const KEYS = { 'AI: Gemini': 'GEMINI_API_KEY', 'AI: OpenRouter (fallback)': 'OPENROUTER_API_KEY', 'AI: Experiential (fallback)': 'EXPLABS_API_KEY' };
const providers = Object.keys(KEYS).map(n => ({ name: n, url: node(n).parameters.url,
  model: node(n).parameters.jsonBody.match(/model: '([^']+)'/)[1], key: process.env[KEYS[n]] })).filter(p => p.key);
const run = (code, $, $input) => new Function('$', '$input', code)($, $input)[0].json;

(async () => {
  const pick = process.argv.slice(2);
  for (const a of authors.filter(x => !pick.length || pick.includes(x.author_id))) {
    // Mimic the Bubble Data API response shape the Fetch nodes return.
    const fetched = { 'Validate & Dedupe': { author: a, books: a.books, as_of_date: process.env.AS_OF || '2026-01-01' } }; // the payload Bubble sends
    const built = run(promptCode, n => ({ first: () => ({ json: fetched[n] }) }));
    const facts = JSON.parse(built.request.messages[1].content);
    console.log(`\n=== ${a.author_id} ${a.name}: ${facts.payout_status}, pending ₹${facts.totals.pending}, next ${facts.next_payout_date}`);
    if (!providers.length) continue;
    await new Promise(r => setTimeout(r, 7000)); // stay under free-tier per-minute limits

    let json, used;
    for (const pr of providers) { // same fallback order as the workflow
      const res = await fetch(pr.url, { method: 'POST',
        headers: { Authorization: `Bearer ${pr.key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...built.request, model: pr.model }) });
      const body = await res.json().catch(() => ({}));
      if (res.ok) { json = body; used = pr.model; break; }
      console.error(`${pr.name} failed ${res.status}: ${JSON.stringify(body).slice(0, 200)}`);
    }
    if (!json) { console.error('all providers failed'); process.exit(1); }
    const email = run(parseCode, () => ({ first: () => ({ json: built }) }), { first: () => ({ json }) });
    console.log(`model: ${used} usage: ${JSON.stringify(json.usage)}\nSubject: ${email.subject}\n\n${email.body}`);
  }
})();
