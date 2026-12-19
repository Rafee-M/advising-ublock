# Optional: show just the number

By default the site shows the visitor badge image next to the eye. The badge
service sends no CORS header, so a page can show that image but can't read the
number inside it. If you'd rather have only the number, with the eye blinking
next to it, deploy this small proxy.

1. In the Cloudflare dashboard go to **Workers & Pages**, then **Create**, then
   **Create Worker**, and deploy the placeholder.
2. Click **Edit code**, replace everything with `counter-proxy.mjs` from this
   folder and deploy.
3. Copy the Worker's address (`https://<name>.<account>.workers.dev`) into
   `visitorCountUrl` in `assets/js/config.js` and push.

Check it from the live site's console. Only requests from the site get an
answer, so a plain `curl` will get `403`:

```js
fetch('https://<name>.<account>.workers.dev', {cache: 'no-store'}).then(r => r.text()).then(console.log)
```

Things to know:

- Each check like that, and each page load, adds one to the count.
- The badge service sees the Worker's address instead of each visitor's. If it
  ever starts limiting or de-duplicating by address, the count may stop
  growing; switch `visitorCountUrl` back to `''` to return to the image.
- If you rename the repo or move the site, update `BADGE` and `SITE` in the
  Worker.
