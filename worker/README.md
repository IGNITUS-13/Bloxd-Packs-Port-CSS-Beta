# Bloxd CSS upload Worker

Proxies image uploads so the GitHub Pages site can get **permanent** `https://iili.io/…` links without each user pasting an API key.

## Deploy (free Cloudflare account)

1. Install Wrangler (once):
   ```bash
   npm install -g wrangler
   ```
2. Login:
   ```bash
   wrangler login
   ```
3. From this `worker/` folder:
   ```bash
   cd worker
   wrangler deploy
   ```
4. Copy the URL Wrangler prints, e.g.
   `https://bloxd-css-upload.<your-subdomain>.workers.dev`
5. Put that URL into `css-beta.js` as `WORKER_URL` (or set it in the page config).

Optional: use ImgBB instead of freeimage:
```bash
wrangler secret put IMGBB_KEY
```

## API

- `GET /` → health JSON  
- `POST /` multipart field `file` (or `image`) → `{ "ok": true, "url": "https://iili.io/….png" }`
