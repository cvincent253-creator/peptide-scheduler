# Peptide Scheduler — Deployment Notes

## ⚠️ CRITICAL: Service Worker Cache Rule

**Every single deployment that changes `index.html` MUST also bump `CACHE_NAME` in `sw.js` in the same commit.**

### Why this matters

The service worker caches `index.html` aggressively. If `sw.js` doesn't change, the SW has no
signal to invalidate its cache and re-fetch the new `index.html`. Result: changes are live on
GitHub Pages but the old version keeps serving on the user's device indefinitely.

This has caused multiple "the update didn't push through" incidents. The fix is always the same:
bump the cache version.

---

## Deployment checklist — do these every time, no exceptions

```
[ ] 1. Bump CACHE_NAME in sw.js by +1
       e.g.  peptide-scheduler-v12  →  peptide-scheduler-v13

[ ] 2. Bump the app version in index.html
       e.g.  v1.6.3  →  v1.6.4

[ ] 3. Update the version comment in sw.js to match
       e.g.  // Version 1.6.3  →  // Version 1.6.4

[ ] 4. git add index.html sw.js [any other changed files]
       sw.js MUST be in git add whenever index.html is included

[ ] 5. git commit + git push origin main

[ ] 6. Wait ~1-2 minutes for GitHub Pages to deploy

[ ] 7. On the device:
         Open app → More tab → "Check for Updates"
         If no update button: force-close app completely, reopen
         May need to reopen a second time for the new SW to fully activate
```

---

## Current cache state

| Push | CACHE_NAME                  | Version | Notes                                      |
|------|-----------------------------|---------|--------------------------------------------|
| 5    | peptide-scheduler-v10       | 1.6.3   | First attempt (rejected — remote ahead)    |
| 6    | peptide-scheduler-v11       | 1.6.3   | After merge; forced SW update              |
| 7    | peptide-scheduler-v11       | 1.6.3   | ⚠️ Forgot to bump — theme didn't show     |
| 8    | peptide-scheduler-v12       | 1.6.3   | Fixed — cowprint theme now reachable       |
| 9    | peptide-scheduler-v12       | 1.6.3   | DEPLOYMENT_NOTES.md committed (no HTML change) |
| 10   | peptide-scheduler-v13       | 1.6.4   | Add 4 Norse Viking themes (Iron & Gold, Stormbringer, Blood Eagle, Valhalla) |
| 11   | peptide-scheduler-v14       | 1.6.5   | Fix auto-update: add skipWaiting() to install event — no more manual updates needed |
| 12   | peptide-scheduler-v15       | 1.6.6   | Add full visual headers for all 4 Viking themes (SVG patterns, rune strips) |
| 13   | peptide-scheduler-v16       | 1.6.7   | Fix runes: replace SVG text with path-drawn rune shapes (no font dependency) |
| 14   | peptide-scheduler-v17       | 1.6.8   | Fix auto-update: call reg.update() on every app open — no more waiting an hour |
| 15   | peptide-scheduler-v18       | 1.6.9   | Guaranteed update: startup version check against version.json wipes cache on mismatch |
| 16   | peptide-scheduler-v19       | 1.7.0   | Add Yggdrasil (green Norse/World Tree) theme |
| 17   | peptide-scheduler-v20       | 1.8.0   | Add 6 galaxy themes: Dark Nebula, Cosmic Void, Andromeda, Solar Flare, Quantum Drift, Supernova |
| 18   | peptide-scheduler-v21       | 1.8.1   | Fix Settings screen showing stale version 1.7.0 |
| 19   | peptide-scheduler-v22       | 1.8.2   | Reminder slots fix, honest notification banner, timed calendar alerts (.ics), library synced to peptidedosages.com (143 entries) |
| 20   | peptide-scheduler-v23       | 1.8.3   | Optional Cloudflare push server for real background alerts (worker/ folder) |
| 21   | peptide-scheduler-v24       | 1.8.4   | Service worker no longer intercepts cross-origin/POST requests (fixes push server connect) |

**Next push should use: `peptide-scheduler-v25`**

---

## version.json (new — required for v1.6.9+ update mechanism)

A tiny file at the repo root. Always update it when bumping the app version.

```json
{"v":"1.6.X"}
```

On every app open, the startup script fetches this with a cache-busting URL (`?_=<timestamp>`). The service worker cannot serve a stale version because the URL never matches anything cached. If the server version differs from the hardcoded `APP_V` in the script, the app wipes all SW caches and reloads — guaranteed to get the latest even with a totally broken/old service worker.

---

## .bat file template

Always write a new numbered .bat file (push9.bat, push10.bat, etc.) so there's a history of pushes.

```batch
@echo off
cd /d "C:\Users\cvinc\AppData\Roaming\Claude\local-agent-mode-sessions\3df0ffe5-a00f-483c-b588-d8ea0550fbbe\a34485c9-1002-42f5-a324-9584930e1d57\local_b797faf5-f05a-4225-8dd9-eb6d105e6f82\outputs\peptide-scheduler"
if exist .git\HEAD.lock del /f .git\HEAD.lock
git add index.html sw.js
git commit -m "v1.X.X brief description of what changed"
git push origin main
echo DONE
```

---

## How the SW update flow works on device

1. New SW installs in the background but **waits** — it doesn't auto-activate
2. The old SW keeps running until the user triggers a skip-waiting signal
3. "Check for Updates" in the More tab sends a `SKIP_WAITING` message → new SW activates
4. If the button isn't visible, fully closing and reopening the app forces a SW lifecycle check
5. A second reopen is sometimes needed for the new SW to fully claim all clients
