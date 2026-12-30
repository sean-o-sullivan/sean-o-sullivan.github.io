# Portfolio publication contract

Read this before drafting, editing, committing or publishing portfolio material.
This applies to human-written copy and model-written copy equally.

## Mandatory privacy and common-sense pass

Evidence that something happened is not permission to publish it. Access to
Stream, project notes, correspondence or a private document does not make that
material public.

Before publication, read the complete changed page and ask:

- Does this quote, paraphrase or expose a private conversation, email, message,
  reference, interview, family interaction or workplace exchange?
- Could the person or organisation be identified from a role, event, date or
  surrounding story even if their name is removed?
- Would this reasonably surprise, embarrass, misrepresent or harm somebody,
  imply an endorsement, or damage a personal or professional relationship?
- Is the detail necessary to explain the work, or is private context being used
  for colour, authority or a dramatic ending?
- Is there confidential employer, collaborator, customer or research material,
  personal contact information, credentials or other sensitive data?

Do not publish private third-party remarks without explicit permission for that
specific disclosure. A general instruction to write or publish a page is not
that permission. Do not assume consent because Seán wrote the draft himself.

Prefer Seán's own supported experience, reasoning and engineering conclusions.
Generalise or omit unnecessary people, organisations, dates and correspondence
details. Removing a name alone is not adequate anonymisation. Do not turn another
person's remark into Seán's belief merely by removing the attribution.

Preserve appropriate project credit, authorship and sourced public statements.
Names and ordinary acknowledgements are not automatically a privacy problem.
Public-source status and permission must be considered separately from whether
the story is flattering or critical.

When a consequential disclosure remains ambiguous, show Seán the exact passage
and proposed generalisation before publishing it. Flag findings in unchanged
pages separately; do not silently rewrite unrelated personal accounts.

## Check the whole publication surface

Review prose, captions, alt text, HTML comments and attributes, filenames, link
targets, downloadable documents, embedded reports and media. Screenshots, video
frames and audio can expose private material that a text search will miss.
Review relevant media directly; never claim it was cleared from filenames alone.
Do not ship private source notes or local media-selection instructions in HTML.

Search is a locator, not the complete judgment pass. Read passages in context.
Use the same check for new pages, revisions, historical summaries and material
retrieved from memory. Keep private source evidence out of public documentation,
commit messages, tests and review fixtures too.

## Release and incident handling

- Inspect the complete diff. Preserve unrelated work and stage only intended files.
- Run proportionate checks and perform the privacy pass before a commit or push.
- Verify the deployed page actually contains the intended copy. A successful
  push alone does not establish that the live site has updated.
- For urgent redaction, publish the safe correction first, then finish the wider
  audit. Do not delay removal for optional stylistic improvements.
- A normal edit does not erase Git history. Rewrite history only with explicit
  authorisation, inspect affected refs, isolate unrelated work and use an exact
  force-with-lease. Verify retained content and report any remaining exposure.
- State audit limits honestly, especially unreviewed media, external documents,
  historical URLs and hosting-provider retention. Never promise total erasure
  when only current pages or reachable Git history were checked.

The final handoff should identify what changed, what was verified and any
remaining publication concern. Keep it concise; do not repeat removed material.

## Logbook (`logbook/`)

An ongoing log of decisions Seán has been involved in on HiPR, the ones that
steer what he is responsible for. Newest first, one note per decision or
moment. Agreed with him on 4 Dec 2026. These rules sit on top of the privacy
pass above.

Adding a note:

- Add it at the top of the list in `logbook/index.html`, copying the markup of
  the note below it (`li.note` with `id`, `time`, and one paragraph with the
  title in `<b>`). Optional last line: `See` with links to related notes.
- Date it as accurately as the record allows: a day, a range, or the month
  when the day is unknown (say so when handing over).
- Do not date the homepage entry. It is pinned in Other with "now", off the
  timeline, so an ongoing log doesn't push the axis.
- Write notes near the time. A log reconstructed months later drifts into a
  tidy story.
- Before he is asked to publish, a chat that didn't write the note checks
  every sentence against the raw record (agreed with him on 30 Dec 2026).

How the notes read:

- Say what happened, in order, in full sentences, first person.
- Keep a reason only where it was given at the time, as part of a sentence.
- End on the last thing that happened.
- Seán's own rules may appear, introduced as rules he set or put forward.
- Titles name the event plainly ("First avionics session"), never a moral
  ("An invitation isn't a task").
- Cut: maxims and morals as closing lines; short punchy closers ("We
  published it."); colon reveals ("My answer then:", "Signed off:");
  verbless fragment lists; "X, not Y" antitheses; em dashes; one sentence
  doing the work of three.
- No bets, confidences or predictions.

People:

- No names, and no role that identifies someone inside the team. Say an
  interaction happened and its general context ("the two owners in the room
  agreed in principle").
- Private conversations: record that it happened, roughly where, and what
  changed in how Seán works. Never what the other person said, their wording,
  or anything only they would know. No direct quotation of anyone.
- Don't smooth. Different people stay in different notes. Record what was
  landed on at the time, even if it was later dropped; when an idea changes,
  add a later note showing the change instead of rewriting the earlier one.
- Links between notes follow ideas, not people. Never chain one person
  through several notes.

Sponsors (agreed with him on 21 Dec 2026):

- No note about a sponsor, a visit or an offer of help. Once something a
  company made or gave is in use, it can appear in the note about that work.
- Name the company only if it has agreed to be named there. Otherwise write
  about the part and leave the company out.
- The Sponsors note of 12 Mar 2026 predates this rule and stays as written.

## Experience (homepage, below the columns)

Positions and roles Seán has held: jobs, internships and responsibilities.
Projects and competition entries belong in the columns. Agreed with him on
19 Dec 2026. These rules sit on top of the privacy pass above.

Form:

- A list under the three columns, above the footer, newest first like the
  columns.
- One line per role: dates, organisation, role, and a short description of
  what he did.
- A line links to a short writeup only when there is something to show.
  The writeup is factual and plain: what the role was, what he did, what came
  of it.
- No hours, pay, managers or colleagues, and nothing said in private.

Before an entry goes up, Seán supplies or confirms each of these:

- The organisation's exact name, and its agreement to be named and linked.
- His title as the organisation would put it, and the months he started and
  finished.
- What he did, with every figure confirmed by him. A figure found in old
  notes or a CV is a lead to check, not a fact to publish.
- For each photo and video, the organisation's yes. A spoken yes is enough.
  Record what they agreed to and the date under Agreements below.
- Photos show only things he built, repaired or assembled himself, or the
  organisation's own photos of its premises. No faces (crop out anyone), no
  customer parts, no product labels, nothing confidential.
- Use the original file or leave the photo out. Never upscale, sharpen or
  regenerate an image.

A role under an NDA gets its title and dates only: no photos, no description
of the work and no writeup. One sentence about the group or company is allowed
if it says only what the company has made public itself.

When an organisation chose another way than his, say what they went with. Do
not say or imply that they were not interested.

Agreements:

- Limerick Mental Health Association: to be named and linked, its own photos
  of its premises, and screens of the app with made-up data. Yes, noted 19 Dec
  2026.
