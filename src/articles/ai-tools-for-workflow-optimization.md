---
title: "AI tools for workflow optimization | Sanjana Sekhar"
heading: "AI tools for workflow optimization"
description: "How Sanjana Sekhar built a set of scheduled AI agents that find, brief and score funding calls for a quantum sensing startup."
summary: "A small team of scheduled AI agents that scan 60+ funding sources, brief and score each call, and keep a searchable proposal history, and how I made them reliable."
order: 2
image: "/images/articles/wireframe-funding-triage.svg"
imagePos: "0% 0%"
---

Since I started at Dirac Labs, I have been the only person working on grants at a 5-person company. I built a small team of AI agents that work in tandem on fixed schedules, to optimize my grant writing workflow. These tools have given me the force, access and efficiency of a small grants team.

## The grants monitor

<figure class="n-fig"><a href="/images/articles/wireframe-funding-triage.svg" target="_blank" rel="noopener"><img src="/images/articles/wireframe-funding-triage.svg" alt="Wireframe of a funding triage dashboard with filters, a fit-color legend and a list of calls ranked by time remaining and fit" width="1400" height="760" loading="lazy" /></a><figcaption>Wireframe of the funding triage dashboard, filtered by fit, deadline, region and theme.</figcaption></figure>

<figure class="n-fig"><a href="/images/articles/wireframe-grants-monitor.svg" target="_blank" rel="noopener"><img src="/images/articles/wireframe-grants-monitor.svg" alt="Wireframe of an opportunity database table with columns for opportunity, region, deadline, fit, funder, link, themes and type" width="1400" height="676" loading="lazy" /></a><figcaption>Wireframe of the opportunity database the agent writes to (placeholder data).</figcaption></figure>

Every weekday morning, an AI monitor sweeps more than 60 funding sources across the US, the UK, Europe, and India. A core set of 9 high-traffic portals, such as Grants.gov, the DoD SBIR site and Innovate UK, is checked on every run. The rest are grouped by theme into 5 weekday buckets: US defense on Mondays, US space and transport (plus India and allied countries) on Tuesdays, US energy and environment on Wednesdays, the UK on Thursdays, and ESA, the EU and NATO on Fridays. Over a working week, the whole list is covered.

The searches come from a versioned keyword file. Each query pairs a funding term, such as BAA or SBIR, with a technology or application term drawn from our past proposals. Each new call is scored 0 to 5 for fit, and added to a Notion database with its funder, deadline, technology theme and application type. To ensure consistency and clean-up, duplicate calls are deleted and expired calls are closed and de-prioritized.

I built a dashboard using Claude Artifacts to show me a visual snapshot of proposals that are upcoming, with toggles to filter for deadlines in the next 2 weeks, country of origin, and theme.

## The solicitation intake scanner

<figure class="n-fig n-fig-doc"><a href="/images/articles/wireframe-short-brief.svg" target="_blank" rel="noopener"><img src="/images/articles/wireframe-short-brief.svg" alt="Wireframe of a short brief document with a title, proposal tag, fit scale, summary text, eligibility callout, key dates table and a numbered path-to-award section" width="700" height="860" loading="lazy" /></a><figcaption>Wireframe of a short call brief (placeholder text).</figcaption></figure>

<figure class="n-fig"><a href="/images/articles/wireframe-opportunity-brief.svg" target="_blank" rel="noopener"><img src="/images/articles/wireframe-opportunity-brief.svg" alt="Wireframe of a one-slide summary of a funding call with panels for dates, pathway to award, documents, partners and relevant topics" width="910" height="509" loading="lazy" /></a><figcaption>Wireframe of a one-slide call summary from the rolling opportunities deck.</figcaption></figure>

While the daily monitor looks for interesting opportunities, I identify the calls that are highly relevant and save all the associated documentation. An AI solicitation-intake scanner reads newly saved documents each morning. It groups the amendments, Q&A documents, templates, and guidance, and sorts them into an associated folder per agency. For each call, the agent prepares a short brief as a Word document, with a type tag (white paper, full proposal, idea or event) and a fit rating. The brief summarizes the key aspects of the proposal topic, builds a table containing important dates, points of contact, funding amount, and all relevant URLs. Critical blockers that determine eligibility are tailored to Dirac Labs and noted. A separate review agent then fact-checks every date, figure, quote and link in the brief against the source documents and fixes anything that's incorrect, to prevent hallucinations.

The brief is uploaded to a shared Drive folder, and the call is logged in a grants submission tracker with statuses like "Discovery", "Ignore", "Submitted" etc. Calls that score 3 or higher also get a 1-slide summary in a rolling opportunities deck, which makes it easy to walk the team through options in daily meetings.

## The ideas database

<figure class="n-fig n-fig-doc"><a href="/images/articles/wireframe-idea-database.svg" target="_blank" rel="noopener"><img src="/images/articles/wireframe-idea-database.svg" alt="Wireframe of an idea database document with grouped ideas, colored tag chips and short descriptions" width="700" height="900" loading="lazy" /></a><figcaption>Wireframe of the ideas database: ideas grouped by category, each with a color-coded tag.</figcaption></figure>

<figure class="n-fig n-fig-doc"><a href="/images/articles/wireframe-idea-proposals.svg" target="_blank" rel="noopener"><img src="/images/articles/wireframe-idea-proposals.svg" alt="Wireframe of the submitted proposals section, each with colored tag chips and a short summary" width="700" height="500" loading="lazy" /></a><figcaption>Each submitted proposal carries the same color-coded tags.</figcaption></figure>

The backbone of grants monitor and the solicitation scanner is a central ideas database. A third AI agent tracks all proposals I've submitted so far, as well as ideas for future ones that are stored in shared Drive folders. The agent prepares a document that contains a summary of each proposal submitted, and tags it with the technology, the function and the domain targeted. I determined the tags by extracting the core themes addressed across proposals. The technology tag covers things like the sensor, AI denoising or magnetic map building. The function tag can be navigation or detection. The domain tag covers ground, rail, air, underwater, subsurface or space. \
As new proposals are submitted, new versions of the database are prepared. A separate agent reads the latest version of the database weekly and updates the information that the monitor and scanner rely on. When a new version appears, the monitor adds any new terms to its keyword file, so the search keeps up with where the company is heading.

## Keeping it in sync: the database reconciler and the watchdog

Two smaller tasks are set up to handle manual changes or slipups. The first is the database reconciler, which tracks changes in the grants tracker. Sometimes, the monitor or scanner are uncertain about fit rating, and flag the call as needing review. All calls that need review are added as tasks for me to follow up on. Once I assess the fit score and make manual edits to the database, the reconciler agent, during its next run, cleans up the backlog. If a call flipped from score 2 to 4, the reconciler triggers the scanner to build a slide for the opportunities deck.

The second task is the watchdog, which runs late every evening, after every other workflow has finished. It checks that each scheduled task actually fired when it was supposed to, and that the monitor logged a successful run. If anything is overdue, it files a re-run task for me. This way, each workflow is kept on track and healthy.

## Bug fixing

Making these AI workflows reliable and consistent took months of small fixes. A few stand out:

**(1) Silent missed runs:** Scheduled tasks only run while my laptop is awake. A whole bucket of sources could go unchecked if my laptop was asleep - this is critical because the flood of calls and the urgency for action imply that funding sources must be scanned at a fixed cadence. I fixed this in 2 ways.

- The monitor now starts every run by reading its log, and it sweeps up to 2 overdue buckets on top of the day's work. If 3 or more are overdue, it files a task for me.
- Separately, I built the watchdog that I described earlier, to check on the status of daily runs.

**(2) Wrong deadlines:** Aggregator websites that collect funding calls often carry stale or misread dates. In one run, the monitor proposed 4 deadline corrections, and every one of them was wrong. To fix this, I added a rule to check for deadline amendments on the official notice only.

**(3) Keyword blind spots:** Searching topic titles against a keyword list caused the grants monitor to miss several interesting and relevant opportunities. Specifically, I remember missing 2 topics that were a near-perfect fit, because neither title used a word like "quantum" or "magnetic". To fix this, the monitor is now instructed to pull the full text of every open topic before assigning fit score.

**(4) Hidden pages:** The main US federal procurement site loads its listings with JavaScript, so plain page fetches returned nothing for weeks. To fix this, I enabled browser access for the agent to query the site's data interface. As an example, this fix resulted in a single run adding 22 new entries, including a whole tier of standing research calls that had been invisible until then.

## The outcomes

By October, the monitor had logged more than 130 opportunities scoring 3 or higher. The company's full proposal history is now searchable by technology and application, which helps whenever a new call needs a quick answer on what we have done before. All the proposals we've submitted in the last 5 months were flagged by this automated pipeline, and honestly it has been far more successful at identifying good opportunities than when I was manually digging for calls on agency websites (which, let's be clear, is often unintuitively designed).

The pipeline is also easily transferable to future grant writers at Dirac Labs, and useful to onboard new team members. The part of me that enjoys good design is constantly searching for ways to make my workflow processes smooth and optimal. Minimizing redundancies and outsourcing non-cognitive tasks to agents frees up a lot more time for good writing (and playing with my cats).
