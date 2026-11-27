# Reusable Branding Implementation Plan

> Executed inline in the session that wrote it (owner asked to start building at once). Steps use checkboxes.

**Goal:** Round label, three text lines, logos and audience voting editable from the host page; one database for every round.
**Architecture:** Text lines are event columns carried in every poll; logos live in `app.logos` and are fetched by
`get_branding()` only when `event.brand_rev` changes; the laptop backup copies logos with the sound files.
**Tech stack:** Postgres (Supabase / PGlite), React 19 + Vite, node --test, Playwright (Python).
**Spec:** docs/superpowers/specs/2026-11-26-reusable-branding-design.md

## Global constraints
- Defaults equal today's text and logos: nothing changes on screen until the host edits.
- Every UPDATE / DELETE in schema.sql has a WHERE clause (existing test).
- Upload: image/png, image/jpeg, image/svg+xml, image/webp; base64 ≤ 1 400 000 chars; at most 16 logos.
- Text lines ≤ 200 chars, trimmed; empty = hidden. Large logo = 1.45× weight.
- Live Round 2 site and both databases untouched until the owner approves.

### Task 1: Database
Files: supabase/schema.sql, tests/db.test.mjs, local/server.mjs (READS set gains get_branding)
Produces: get_state.event / get_results.event / jury_get.event gain round_label, welcome_line, theme_line, footer_line,
brand_rev; get_branding() → {rev, logos:[{id,name,group_label,size,aspect,src}]};
admin_set_branding(_pass,_round_label,_welcome_line,_theme_line,_footer_line);
admin_save_logo(_pass,_id,_name,_group_label,_size,_aspect,_mime,_b64) → id; admin_delete_logo(_pass,_id);
admin_order_logos(_pass,_ids int[]); admin_export logos (with _sounds) + in sounds_sig; import_state logos;
snapshot.event.round_label; admin_list_archives[].round.
- [ ] tests first (seed, text, logo CRUD + limits, archive label, backup copy, seed-once) → run, see fail
- [ ] schema → npm test green → commit

### Task 2: Branding store and shared UI
Files: app/src/lib/api.js, app/src/ui.jsx
Produces: applyBrand(ev) also loads logos when ev.brand_rev changes; useLogos() → logos array;
groupLogos(logos) → [{label, logos}]; weight(l) = (size==='large'?1.45:1)/√aspect; Masthead({title, sub, round, …});
Footer({text}); CREDITS and ROUND removed.
- [ ] implement → build passes → commit

### Task 3: Pages
Files: Screen.jsx, Audience.jsx, Jury.jsx, Results.jsx, Host.jsx (jury card print), lib/record.js
- [ ] round label / welcome / theme / footer from the event; record.js logo strip from the store → build → commit

### Task 4: Host page
Files: Host.jsx
- [ ] EventForm: Audience On/Off (Off = 100, On starts 75), four text boxes, saves admin_set_event + admin_set_branding
- [ ] LogoCard: preview plate, rows with ▲▼ / name / heading / Normal-Large / Save / Delete, Upload (measures aspect)
- [ ] build → commit

### Task 5: Docs and acceptance (the acceptance checks live here so they run)
Files: docs/reference.md
- [ ] "Branding and logos" section
- [ ] npm test green; npm run build green; tests/e2e.py green against the in-memory server
- [ ] screenshots: projector welcome + voting, phone, jury, results, host form + logo card after upload / reorder / Large
- [ ] commit; report to owner with screenshots
