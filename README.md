# BookLeaf: Author Royalty Dashboard & Automated Notification System

**Stack:** Bubble.io (database, authentication, privacy rules, UI, workflows) · n8n Cloud (automation) · LLM via the Experiential Labs gateway (`gpt-6-luna:free`)

| | |
|---|---|
| Live app | https://vardanagarwal11.bubbleapps.io/version-test |
| Author login | `priya.sharma@email.com` / *(see submission email)* |
| Admin login | `admin@bookleaf.test` / *(see submission email)* |
| n8n workflow | `n8n/royalty_summary_workflow.json` |
| Sample AI output | `docs/sample_emails.md` (one email per author, unedited) |

## Architecture at a glance

```mermaid
flowchart LR
  subgraph Bubble["Bubble app (free plan)"]
    UI["Portal UI<br/>(one HTML element, bubble-ui/)"]
    DB[("Author · Book · Payout<br/>NotificationLog · User")]
    WF["Page workflow<br/>Generate & Send"]
  end
  subgraph n8n["n8n Cloud"]
    WH["Webhook<br/>+ secret check + 2-min dedupe"]
    PR["Build AI Prompt<br/>(royalty_logic.js inlined)"]
    G["Gemini"]
    X["Experiential Labs<br/>(fallback)"]
    PA["Parse AI Output"]
  end
  DB -- privacy-filtered searches --> UI
  UI -- "bubble_fn_generate(author payload)" --> WF
  WF -- "1. create Pending log" --> DB
  WF -- "2. POST JSON + X-BookLeaf-Secret" --> WH
  WH --> PR --> G
  G -- error --> X
  G --> PA
  X --> PA
  PA -- "{status, email_subject, email_body}" --> WF
  WF -- "3. mark Success / Failed" --> DB
```

## Repo contents
| Path | What |
|---|---|
| `n8n/royalty_summary_workflow.json` | n8n export. Import it via *Workflows → Import from file* |
| `scripts/royalty_logic.js` | The royalty rules (badge status, ₹1,000 threshold, next payout date). The **same code** runs in the importer and inside the n8n prompt node |
| `scripts/royalty_logic.test.js` | Tests the rules against all 10 authors in the real dataset: `node scripts/royalty_logic.test.js` |
| `scripts/build_workflow.js` | Generates the n8n JSON, inlining `royalty_logic.js` so the logic lives in one place |
| `scripts/test_prompt.js` | Runs the workflow's real prompt node outside n8n, against any author |
| `scripts/import_to_bubble.js` | Legacy: Data API importer for a paid plan (unused on the free plan; data is loaded by CSV upload) |

---

## 1. Database schema and why

```
User ──1:1── Author ──1:N── Book      (joined on author_id)
                │             │
                ├──1:N── Payout ─┘    (joined on author_id / book_id)
                └──1:N── NotificationLog ── triggered_by → User
```

| Type | Key fields |
|---|---|
| **User** (built-in) | `role` (option set Role: Author / Admin), `author` → Author |
| **Author** | `author_id`, name, email, phone, city, joined_date, `total_books`, `total_earned`, `total_paid`, `total_pending`, `payout_status` |
| **Book** | `book_id`, `author_id` (text join to Author), title, isbn, genre, status, publication_date, mrp, author_royalty_per_copy, total_copies_sold, total_royalty_earned, royalty_paid, royalty_pending, last_royalty_payout_date, print_partner, `available_on` (list of texts), `payout_status` |
| **Payout** | `author_id`, `book_id` (text joins), amount, payout_date |
| **NotificationLog** | `author`, `status` (option set: Pending / Success / Failed), trigger_type (Single / Bulk), triggered_by, email_subject, email_body, error_message, completed_at |

Option set **PayoutStatus** (Fully Paid / Pending / Overdue / Not Published) has a `color` attribute, so a badge's colour is a single dynamic expression rather than a stack of conditionals.

**Why it's structured this way**
- **Author is separate from User.** Login identity and business data are different concerns. Admins have no Author record, and privacy rules chain cleanly: `This Book's author is Current User's author`.
- **Field names match the dataset** (`total_royalty_earned`, `last_royalty_payout_date`, …). So the Data API returns exactly what `royalty_logic.js` expects, and there is no mapping layer to drift.
- **Payout is its own type.** The admin detail page needs a payout history. The dataset only has the cumulative `royalty_paid` and `last_royalty_payout_date`, so each book that has received money gets one Payout row (amount = paid to date, date = last payout). Real per-quarter payouts would slot into the same table.
- **Totals and status are stored on Author** (denormalised). The admin list has to filter by city, by payout status and by name. Stored fields make those plain server-side search constraints, instead of N nested searches per row on a free-tier app. They are written by the importer, using the same tested logic n8n uses. *Trade-off:* in production, recording a payout must recompute them, for example with a database trigger or a nightly scheduled backend workflow.
- **NotificationLog is created by Bubble before n8n is called** (status Pending), then the same workflow updates that row from n8n's synchronous reply, so every request leaves exactly one auditable record even if n8n never answers.

### Business rules (`scripts/royalty_logic.js`)
- **Badge:** Green = nothing pending. Red = pending, and either the last payout was more than 90 days ago or a published book has never been paid and is more than 90 days old. Otherwise Yellow. Unpublished books are Grey.
- **₹1,000 minimum (from the Knowledge Base):** if an author's *total* pending is under ₹1,000, it rolls over to the next quarter, so it is **Pending, not Overdue**. Example: Kavita Deshmukh's ₹850.
- **"Today" is pinned to 1 Jan 2026** (`AS_OF`). Every payout date in the dataset falls in 2025. Measured against the real current date (Dec 2026), *every* pending book would be red, so the yellow state could never appear. Pinning the date gives the intended mix: 1 fully paid, 4 pending and 5 overdue authors. Set `AS_OF = null` to use the live date.
- **Next payout date (from the Knowledge Base):** the earliest "quarter end + 45 days" on or after today. On 1 Jan 2026 that's **14 Feb 2026**.

## 2. Privacy rules
| Type | Rules (everyone else: nothing visible, not searchable) |
|---|---|
| Author | `admin`: Current User's role is Admin · `own_record`: This Author is Current User's author |
| Book / Payout | `admin` · `own_books` / `own_payouts`: This Thing's author is Current User's author |
| NotificationLog | `admin` only |
| User | `admin` · `self`: This User is Current User |

The own-record rules also require that Current User's author is not empty, so a user with no linked author can't match records that have no author. To test, log in as two different authors. Each one's searches return only their own books, even through the browser's network calls.

## 3. Bubble ↔ n8n integration

Bubble's free plan blocks inbound Data/Workflow API calls, so n8n cannot call Bubble back. The integration is therefore **one synchronous request**: Bubble sends everything n8n needs and writes the result from n8n's reply.

```mermaid
sequenceDiagram
  actor Admin
  participant UI as Portal UI (HTML element)
  participant WF as Bubble workflow
  participant DB as Bubble DB
  participant N as n8n webhook
  participant AI as Gemini → Experiential
  Admin->>UI: Generate & Send (or bulk)
  UI->>WF: bubble_fn_generate([author_id, trigger, payload])
  WF->>DB: Create NotificationLog (Pending)
  WF->>N: POST payload, X-BookLeaf-Secret
  N->>N: validate secret + body, dedupe 2 min
  N->>AI: prompt (figures pre-computed)
  AI-->>N: {"subject","body"} JSON
  N-->>WF: {status:"Success", email_subject, email_body}
  WF->>DB: Log = Success + subject/body (or Failed + error)
  DB-->>UI: live re-render, badge turns "Sent"
```

- **Bubble side:** API Connector call `n8n - royalty_summary` (POST, JSON body `<payload>`, private header `X-BookLeaf-Secret`, "include errors" on). The page workflow runs: create log → call n8n → "Make changes" (only when `body status = Success`) → "Make changes" to Failed otherwise, with the error body.
- **n8n side (10 nodes):** Webhook → Validate & Dedupe → Accept? → Build AI Prompt → AI: Gemini → (error) AI: Experiential → Parse AI Output → Respond Success / Failed; rejected requests get a 409.
- **Bulk send:** the UI queues authors with a pending balance and sends one every 8 s to stay inside free-tier rate limits; the button shows progress, then a "N sent / N failed" summary.
- **Why the payload comes from Bubble:** the admin's browser already holds the privacy-filtered records, so n8n needs no Bubble credentials and never reads the database.

## 4. Prompt strategy
- **Numbers are computed in code, never by the LLM.** The model receives clean JSON (per-book rows, totals, `payout_status`, `next_payout_date`, `below_minimum_threshold`, `any_overdue`, `in_production_books` with their stage) and only writes prose. The prompt forbids it from calculating or inventing figures. This removes arithmetic hallucination.
- **The Knowledge Base is in the system prompt** (royalty policy, quarterly cycle and 45-day window, ₹1,000 rollover, production stages, distribution), along with the **tone guidelines** verbatim.
- **Explicit branches for every edge case:** fully paid → a warm acknowledgement · below threshold → explains the rollover and promises no date · overdue → owns it up front ("that's on us"), apologises, commits to a 48-hour follow-up (as the tone guide asks) · in production → stage update, and for Cover Design a nudge that it usually waits on the author's approval.
- **Voice:** the first versions were accurate but robotic. Fixed with explicit voice rules (we/you, contractions, figures woven into sentences, no "kindly"/"as per") plus **one example email for a fictional author**, which the prompt says never to copy figures from. A "say each thing once" rule stopped the 48-hour promise appearing three times.
- **Structured output:** JSON mode (`response_format: json_object`), validated in *Parse AI Output*. Anything malformed goes to the failure path.
- **Model choice:** `gpt-6-luna:free` through the Experiential Labs gateway costs $0 (verified: each response reports `usage.cost: 0`). The workflow speaks the OpenAI chat format, so changing providers means changing the URL and model name only.

## 5. Error handling

| Failure | What happens | Where the user sees it |
|---|---|---|
| Wrong/missing secret, bad body | n8n returns 409 `Failed` | Log: Failed + reason |
| Same author twice within 2 min | n8n dedupe returns 409 | Log: "Duplicate request within 2 minutes" |
| Gemini down / 503 / rate limit | Error branch → Experiential Labs (verified live 2026-12-22) | Nothing: email still arrives |
| All AI providers fail or reply unusable | `Respond: Failed` with the error | Log: Failed + message |
| n8n unreachable | Bubble API call returns error, log marked Failed | Log: "n8n did not return a summary" |
| No reply within 90 s | UI shows the Pending log as "Timed out" | Badge + note in the author drawer |
| Figures | Computed in code (`royalty_logic.js`, unit-tested), the AI only words them | — |

OpenRouter was tried as a middle fallback and removed: its free model spent the whole token budget "reasoning" and returned no email.

## 6. Setup (to reproduce)

1. **Data:** Bubble editor → Data → App data → upload `data/Author.csv`, `Book.csv`, `Payout.csv` (comma delimiter). Books and payouts join authors on the text `author_id` / `book_id`.
2. **n8n:** import `n8n/royalty_summary_workflow.json` (generated by `node scripts/build_workflow.js`), add the Gemini and Experiential Labs credentials, set the webhook secret, publish.
3. **Bubble API Connector:** POST to the n8n webhook URL with the same secret; initialize it with a sample payload.
4. **UI:** `node scripts/build_ui.js` → paste `bubble-ui/dist/app.bubble.html` into the index page's HTML element (the `{{list}}` placeholders become Bubble searches). `bubble-ui/dist/preview-*.html` run locally with sample data.
5. **Tests:** `node scripts/royalty_logic.test.js`.

**Live:** Bubble app `vardanagarwal11` (version-test), n8n workflow "BookLeaf - Royalty Summary Generator".

## 7. Challenges and learning log
Bubble was new to me. Here's how I approached it, and what went wrong.

- **Learning approach:** I designed the schema the way I would in SQL first (tables, foreign keys, what to derive and what to store), then mapped it to Bubble concepts. Data types are tables, "a field of type Author" is a foreign key, an option set is an enum, and privacy rules are row-level security. For the repetitive editor work (creating 50+ fields, privacy rule matrices) I used Bubble's built-in AI Agent with an exact spec, then **checked every type, field and rule against the spec by hand.** It made one substitution worth knowing about, covered below.
- **Inbound API on the free plan:** Bubble's current free plan blocks *inbound* API calls even on `version-test` ("This application does not expose an API"), while calls *out* through the API Connector still work. I first built the brief's fetch-plus-callback design, then (no paid plan) switched to a single synchronous request: Bubble sends the full payload and writes the result from n8n's reply. The `seed_user` / `notification_callback` backend workflows and the reference fields only that design used were removed.
- **"Sign the user up" isn't available in backend workflows.** The seeding workflow uses *Create an account for someone else* (which takes an email and password) followed by *Make changes* to set `role` and `author`.
- **The dataset's dates vs. today:** see the `AS_OF` decision above. Without it, the badge logic would technically be correct but would show no yellow state at all.
- **Free LLM rate limit (10 requests/min):** found while generating sample emails. It led to the 7-second spacing on the bulk trigger and longer retry waits on the AI node.
- **Prompt iteration:** three rounds, documented in section 4. The test harness (`scripts/test_prompt.js`) runs the exact node code outside n8n, which made iterating fast and free.

### Added 2026-12-22
- **Bubble API Connector field drift:** after the call was edited it needed re-initializing; until then Bubble read every reply field as empty and marked good emails Failed. Re-initializing changed the field paths (`body status`…), so the workflow steps were rewired and verified end to end.
- **Mobile:** the portal draws inside a fixed full-screen root; the fixed-width Bubble page behind it caused a phantom horizontal scrollbar. Fixed with one CSS rule, plus phone layouts for rows, KPIs, book cards and nav tabs (tabs now track the section in view).
- **Free-tier AI is flaky:** a Gemini 503 during a bulk run proved the fallback chain matters; the chain was simplified to Gemini → Experiential and tested by deliberately breaking Gemini.
