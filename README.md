# BookLeaf: Author Royalty Dashboard & Automated Notifications

**Stack:** Bubble.io (database, login, privacy rules, UI, workflows) · n8n Cloud (automation) · Gemini, with Experiential Labs as a free fallback.

Authors log in and see their books, royalties, payout history and payout status. Admins see every author, can filter them, and with one click (or in bulk) send each author an AI-written royalty summary. Every request is recorded in a notification log.

| | |
|---|---|
| **App** | https://vardanagarwal11.bubbleapps.io/version-test |
| **Video walkthrough** | https://youtu.be/WjPC1Un6Kug |
| **Admin login** | `admin@bookleaf.test` / `j49{xDG<` |
| **Author login** | `priya.sharma@email.com` / `m<YI5y/3` |
| **Access** | The reviewer is invited to the n8n workspace. They could not be added as a Bubble collaborator: Bubble's free plan doesn't allow collaborators, so the app's structure is described in this README instead. |
| **n8n workflow** | "BookLeaf - Royalty Summary Generator" (`n8n/royalty_summary_workflow.json`) |

## Architecture

```mermaid
flowchart LR
  subgraph Bubble["Bubble app (free plan)"]
    UI["Portal UI<br/>(bubble-ui/)"]
    DB[("Author · Book · Payout<br/>NotificationLog · User")]
    WF["Generate & Send<br/>workflow"]
  end
  subgraph n8n["n8n Cloud"]
    WH["Webhook<br/>secret check + 2-min dedupe"]
    PR["Build AI Prompt<br/>(royalty_logic.js)"]
    G["Gemini"]
    X["Experiential Labs<br/>(fallback)"]
    PA["Parse + quality check"]
  end
  DB -- privacy-filtered data --> UI
  UI -- "Generate & Send" --> WF
  WF -- "1. log Pending" --> DB
  WF -- "2. POST + secret" --> WH
  WH --> PR --> G
  G -- error --> X
  G --> PA
  X --> PA
  PA -- "subject + body" --> WF
  WF -- "3. log Success / Failed" --> DB
```

## Database

```
User ──1:1── Author ──1:N── Book
                ├──1:N── Payout
                └──1:N── NotificationLog ── triggered_by → User
```

| Type | Key fields |
|---|---|
| **User** | `role` (Author / Admin), `author` → Author |
| **Author** | author_id, name, email, phone, city, joined_date, stored totals (earned / paid / pending) and payout_status |
| **Book** | book_id, author_id, title, ISBN, genre, status, publication date, MRP, royalty per copy, copies sold, royalty earned / paid, last payout date, print partner, available_on |
| **Payout** | author_id, book_id, amount, payout_date |
| **NotificationLog** | author, status (Pending / Success / Failed), trigger (Single / Bulk), triggered_by, email subject and body, error, completed_at |

**Why this shape**
- **Login is separate from business data.** A User links to one Author; admins have none. This keeps privacy rules simple: "this book's author is the current user's author".
- **Field names match the dataset**, so the same royalty code reads Bubble data, the CSVs and the n8n payload without any mapping.
- **Totals and status are stored on Author** so the admin list can filter by city, status and name with plain searches. In production, recording a payout would recompute them.
- **Every request gets one log row**, created before n8n is called, so nothing goes unrecorded even if n8n never answers.

**Royalty rules** (`scripts/royalty_logic.js`, unit-tested against all 10 authors)
- **Green (Fully Paid):** nothing pending. **Red (Overdue):** pending, and the last payout (or publication, if never paid) was more than 90 days ago. **Yellow (Pending):** everything else. **Grey:** not published.
- **₹1,000 minimum:** a total under ₹1,000 rolls over to the next quarter, so it shows as Pending, never Overdue.
- **Next payout:** the first "quarter end + 45 days" on or after today.
- **Figures are calculated as of 1 Jan 2026, the sample dataset's as-of date.** Every payout in the dataset is from 2025, so measured against the real date every pending book would be Overdue and the Pending state could never appear. The pinning is deliberate, and both portals say so in a line under the header: "Sample dataset · royalties calculated as of 1 Jan 2026". To use the real date, leave `status_as_of` empty.

**Privacy rules:** admins see everything. An author sees only their own Author, Books and Payouts, and nothing in NotificationLog. Users see only themselves. Everyone else sees nothing and can't search.

## Bubble ↔ n8n integration

Bubble's free plan blocks incoming API calls, so n8n can't call Bubble back. Instead, each summary is one request: Bubble sends n8n everything it needs and saves n8n's reply.

```mermaid
sequenceDiagram
  actor Admin
  participant UI as Portal UI
  participant WF as Bubble workflow
  participant DB as Bubble DB
  participant N as n8n
  participant AI as Gemini → Experiential
  Admin->>UI: Generate & Send (or bulk)
  UI->>WF: author data
  WF->>DB: NotificationLog = Pending
  WF->>N: POST payload + X-BookLeaf-Secret
  N->>N: check secret, dedupe 2 min
  N->>AI: prompt with pre-computed figures
  AI-->>N: {"subject","body"}
  N-->>WF: {status, email_subject, email_body}
  WF->>DB: Success + email (or Failed + reason)
  DB-->>UI: badge turns "Sent"
```

- **Bulk send** goes to authors who have a pending balance and haven't had a summary in the last 24 hours. It sends one every 8 seconds to stay inside the free AI limits, then shows "N sent / N failed".
- **n8n never reads the database.** The admin's browser already has the privacy-filtered records, so n8n needs no Bubble credentials.

## Prompt strategy
- **Code does the maths, the AI writes.** The model receives finished figures (per book: copies, earned, paid, pending, last payout, status; plus totals and the next payout date) and is told never to calculate or invent numbers.
- **The Knowledge Base and tone guide are in the system prompt** (quarterly cycle, 45-day window, ₹1,000 rollover, production stages).
- **Every case has an explicit instruction:** fully paid → warm thanks. Under ₹1,000 → explain the rollover, no date. Overdue → own it ("that's on us"), apologise, promise a reply within 48 hours. In production → stage update, plus a nudge at Cover Design, which usually waits on the author.
- **Voice:** "we/you", contractions, figures woven into sentences. One example email for a fictional author sets the tone, and a "say each thing once" rule stops repetition.
- **Output is JSON** (`subject`, `body`) and is checked before use. An email that corrects itself mid-text (e.g. "wait, it earned…") is rejected.

## Error handling

| Failure | What happens | What the admin sees |
|---|---|---|
| Wrong secret | n8n refuses the call (403) before any node runs | Failed |
| Incomplete request (no author or books) | n8n rejects it (409) | Failed + reason |
| Same author twice within 2 min | Duplicate blocked | "Duplicate request within 2 minutes" |
| Gemini down or rate-limited | Experiential Labs writes the email instead | Nothing; the email still goes out |
| Both AIs fail, or the reply is unusable | Failure response with the error | Failed + message; click again to retry |
| n8n unreachable | The Bubble call fails | Failed: "n8n did not return a summary" |
| No reply within 90 s | The log shows as timed out | "Timed out" badge |

## UI
- **One responsive interface** (`bubble-ui/`) for three views: login, author dashboard and admin portal. It uses BookLeaf's colours and works down to phone width.
- **Author dashboard:** greeting with their status in one line, earned/paid donut, totals, My books (cards by default, or a table with title, ISBN, genre, status, publication date, MRP and platforms; the table scrolls sideways on phones) and payout history.
- **Admin portal:** overdue authors first, totals, search and filter by city and status, an author drawer with Generate & Send, bulk send, and a live notification log.
- **New accounts with no books** get a welcome page explaining how payouts work, instead of an empty dashboard.
- **"Test logins" card (admin only):** gives any email a temporary password. If the email has no account yet, it creates one and links it to the matching author.

## Repo contents
| Path | What |
|---|---|
| `bubble-ui/` | UI source; `node scripts/build_ui.js` builds `dist/app.bubble.html` (pasted into Bubble) plus local previews |
| `bubble-ui/temppw.html` | The admin "Test logins" card (a separate Bubble HTML element) |
| `n8n/royalty_summary_workflow.json` | Export of the live n8n workflow (its code nodes come from `scripts/build_workflow.js`) |
| `scripts/royalty_logic.js` | Royalty rules shared by the UI and n8n; tests: `node scripts/royalty_logic.test.js` |
| `scripts/test_prompt.js` | Runs the real prompt against any author outside n8n |
| `data/*.csv` | Data as uploaded to Bubble (built by `scripts/make_csv.js`) |

**To reproduce:**
1. Upload the three CSVs in Bubble (Data → App data).
2. Import the n8n JSON, add the Gemini and Experiential credentials and the webhook secret, then publish.
3. Point Bubble's API Connector at the webhook with the same secret.
4. Paste the built HTML into the index page.

## Challenges and what I learned
- **Bubble was new to me.** I designed the schema as I would in SQL, then mapped it to Bubble: data types are tables, Author fields are foreign keys, option sets are enums, and privacy rules are row-level security.
- **The free plan blocks incoming API calls,** so the planned "n8n fetches data, then calls back" design couldn't work. I replaced it with the single synchronous request above.
- **Building the UI as a single HTML element** gave full control over design and phone layout. Bubble still provides the data, login, privacy rules and workflows.
- **Free AI tiers are unreliable:** Gemini sometimes returns 503s, and OpenRouter was dropped because its free model returned no text. So there's a fallback provider, gaps between bulk sends, and a quality check on every email.
- **Keeping the numbers out of the AI** was the most important prompt decision. All figures come from one tested file.
