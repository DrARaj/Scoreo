# Desktop app implementation plan

> Executed inline (owner: "proceed and complete it properly"). Spec: docs/superpowers/specs/2026-11-26-desktop-app-design.md

- [ ] 1. Server additions (--home, /status, parent stop) + get_version in schema; root db test; desktop server test
- [ ] 2. Logic modules (util, settings, online, health, outbox, devbox, archives) + unit tests; devbox.sql + rules test
- [ ] 3. Main process, preload, start screen; stage script; npm start runs
- [ ] 4. End-to-end test with the real app (offline event, login, big screen, vote, stop)
- [ ] 5. Package: installer + portable; run the portable exe by hand; screenshots
- [ ] 6. Docs (desktop-app.md, reference), commit; acceptance: every test above green, both exe files built
