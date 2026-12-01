# Product Marketing Context — Scoreo

Document version: 1.0.0  
Updated: 2026-12-01

## 1. Product Overview
- **Product Name:** Scoreo (formerly *Pitch Poll*)
- **One-line description:** Live jury and audience pitch-scoring platform that runs online, offline on a Windows laptop, or both at once with instant failover.
- **What it does:** Scoreo gives event organizers a host control panel, private judge scoring links, optional QR-based audience phone voting, and a synchronized projector display with countdowns, audio stingers, and staged score reveals. Every vote and score runs through a locked PostgreSQL RPC boundary—using Supabase + Netlify online, or `@electric-sql/pglite` on a Windows laptop offline.
- **Category:** Live Event & Pitch Competition Scoring Software (Open Source, MIT License).
- **Pricing / Model:** Free and open-source (MIT).

## 2. Target Audience (ICP)
- **Primary organizations:** Universities, incubators, accelerators, hackathons, and public-health / innovation pitch competitions.
- **Decision-makers & operators:** Event organizers, faculty coordinators, student organizing teams, and AV/stage leads.
- **Jobs to be done:**
  1. Collect structured rubric scores from multiple judges without chasing spreadsheets.
  2. Optionally blend audience 0–10 phone votes without leaking live averages before voting closes.
  3. Keep the stage show running even if venue Wi-Fi drops mid-event.

## 3. Problems & Pain Points
- Spreadsheets and Google Forms leak scores, lack a stage-ready projector view, and break down when calculating weighted jury + audience totals live.
- Generic polling tools (Mentimeter, Slido) are not built for multi-criteria judge rubrics, tamper-locked ballots, or offline local-network failover.
- Venue Wi-Fi failures during live events stall scoring and delay award announcements.

## 4. Differentiation
- **Jury-first by default (`jury_weight = 100`), audience on demand:** Flip audience voting on (`jury_weight < 100`) per event without code changes; averages stay hidden behind an Ornstein-Uhlenbeck decoy bar until voting closes.
- **Strict database boundary:** 31 `SECURITY DEFINER` `public.*` RPCs, append-only triggers on votes/scores, and 30-second CSV/JSON archive exports.
- **Active-passive laptop failover:** The Windows desktop app mirrors the online database every 5 seconds and switches Host + Big Screen to the laptop in one click.
- **Zero-code branding:** Round labels, welcome text, colors, criteria, and sponsor logos are edited live from the host panel.

## 5. Brand Voice & Proof Points
- **Tone:** Clear, practical, trustworthy, calm under live-event pressure. Avoid hype or SaaS buzzwords.
- **Proof points (verified in repo):**
  - 39/39 database, security, and scoring tests (`npm test`).
  - 20/20 desktop app unit tests (`desktop/npm test`).
  - 105/105 documentation and repo invariant checks (`tests/docs.test.mjs`).
  - Built and used for the Public Health Innovation Challenge (PHIC 2026).

## Changelog
- **1.0.0 (2026-12-01):** Initial product marketing context drafted from codebase for Scoreo.
