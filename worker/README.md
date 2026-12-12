# Peptide push server (optional)
Free Cloudflare Worker that sends real push alerts at dose time. `worker.js` is the ready-to-paste bundle; `src/worker.js` is the readable source.
Needs: KV binding `STORE`, variable `VAPID_PUBLIC_KEY`, secret `VAPID_PRIVATE_KEY`, cron `* * * * *`.
The private key is NOT in this repo.
