# Submission checklist and video script

Deadline: **24 Dec 2026, 23:59 IST**

## What's left (your side)

- [ ] **Add the reviewer to Bubble:** Settings → Collaborators → invite `musavir@bookleafpub.in`.
- [ ] **Give the reviewer access to n8n:** invite `musavir@bookleafpub.in` to the n8n workspace (view access is enough) or share the workflow with them.
- [ ] **Deploy Bubble to live:** in the editor, Deploy to Live. The live database starts **empty**, so then go to Data → App data → "Copy and restore database" and copy *development → live*. Otherwise the live app has no authors or logins.
- [ ] **Test both logins on the live URL** (`https://vardanagarwal11.bubbleapps.io`):
  - admin: `admin@bookleaf.test`
  - author: `priya.sharma@email.com`
  - The passwords you generated are in `.env`. If the live database was copied after you set them, they work there too. If not, use the "Test logins" card on live to make new ones.
- [ ] **Record the 3–5 minute video** (script below) and get a shareable link.
- [ ] **Send the submission:**
  - live app URL
  - the two test logins and their passwords
  - GitHub repo link: https://github.com/ferbisbuildin/BookLeaf-Assignment (it contains the n8n JSON and the README)
  - the video link
- [ ] *(Optional)* Clear old test entries from the notification log before recording, so the demo starts clean.

## Video script (about 4 minutes)

Before recording: log out, have the n8n workflow open in a second tab, and keep the Bubble editor ready in a third.

**0:00–0:20 · Intro**
> "This is the BookLeaf royalty portal. Authors see their royalties, and admins send each author an AI-written royalty summary, built with Bubble for the app and n8n for the automation."

**0:20–1:10 · Author portal**
1. Log in as Priya.
   > "One login page for everyone. Bubble checks the role and sends you to the right view."
2. Point at the greeting line, the donut and the totals.
   > "The first line tells her where she stands, using the same rules the email uses."
3. Scroll to the book cards and point at the badges (green, yellow, red) and the progress bar on a book still in production.
4. Scroll to Payout history.
   > "Privacy rules mean Priya can only ever see her own books, even if she inspects the network calls."

**1:10–2:10 · Admin portal**
1. Log out and log in as admin.
2. Walk through the hero line ("N authors waiting on overdue royalties"), "Needs attention", the totals, then search and filter by city and status.
3. Open an overdue author: their books, payout history and status line.
   > "Overdue means pending more than 90 days. Balances under ₹1,000 roll over, so they show as Pending, not Overdue."

**2:10–3:20 · Trigger a summary, then show n8n**
1. Click **Generate & Send** and show the button changing to "Generating summary…".
2. Switch to the n8n tab and open the new execution. Walk through the nodes:
   > "Webhook with a secret check and 2-minute duplicate block, Build AI Prompt where code works out every figure, Gemini writes the email, Experiential Labs takes over if Gemini fails, then a quality check."
3. Go back to Bubble: the badge is now **Sent**. Open the email.
   > "Every number came from code, not the AI. The tone follows BookLeaf's guide: it owns the delay and promises a reply within 48 hours."
4. Open the notification log and click an entry.

**3:20–3:50 · Bulk send and errors**
1. Click the bulk button and point out that it skips authors who were already sent a summary today.
2. Let it run, or stop it after two.
   > "One every 8 seconds to stay inside the free AI limits. Failures are logged with the reason, and duplicates are blocked."

**3:50–4:15 · Wrap-up**
> "Main decisions: Bubble's free plan blocks incoming API calls, so each summary is one request and reply. The AI never does the maths. And everything is in the README on GitHub."

**Tips:**
- Record at 1440 px or wider.
- Zoom the browser to 110% so text is readable.
- If Gemini is slow, keep talking over the n8n canvas while it runs.
