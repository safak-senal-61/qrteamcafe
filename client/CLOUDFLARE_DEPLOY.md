# Deploy the QRDers Next.js frontend to Cloudflare Workers

This guide deploys only the `client/` Next.js application. The existing API at
`https://api.qrders.com.tr` remains a separate service and is not migrated by
this change.

## Prerequisites

- A Cloudflare account with the `qrders.com.tr` zone active.
- Node.js compatible with the current Next.js 16 project.
- Wrangler authentication (`npx wrangler login`).
- A verified Resend sender if the contact form is used in production.

## Install and test

From the repository root:

```bash
cd client
npm install
```

This updates `package-lock.json` with the new OpenNext and Wrangler dependencies.
Commit the updated lockfile before using `npm ci` in a clean CI deployment.

Create `.env.local` for the build:

```dotenv
NEXT_PUBLIC_API_URL=https://api.qrders.com.tr
```

For local Worker secrets, copy `.dev.vars.example` to `.dev.vars` and fill in
the Resend values. Never commit either secrets file.

Run a production-runtime preview:

```bash
npm run preview
```

## Automated preview from GitHub Actions

The pull-request workflow can deploy an isolated preview to the Worker’s
`workers.dev` address without touching the production domain.

In GitHub repository **Settings → Secrets and variables → Actions**:

- Add repository secret `CLOUDFLARE_API_TOKEN` with permission to edit Workers
  Scripts in the intended Cloudflare account.
- Add repository variable `CLOUDFLARE_PREVIEW_DEPLOY` with value `true`.

The workflow uses the account ID already configured in the workflow and deploys
only the `qrders-web` Worker. It does not attach `qrders.com.tr` or change DNS.
After the workflow succeeds, find the `qrders-web.<workers-dev-subdomain>.workers.dev`
URL in the deployment output or Cloudflare Workers dashboard.

If you prefer a manual preview, continue with the commands below.

## Deploy

1. Log in once: `npx wrangler login`.
2. Add the contact-form secret (if the contact form is enabled):

   ```bash
   npx wrangler secret put RESEND_API_KEY
   npx wrangler secret put RESEND_FROM_EMAIL
   ```

3. Ensure `NEXT_PUBLIC_API_URL=https://api.qrders.com.tr` is present in the
   build environment. It is embedded at build time.
4. Deploy from `client/`:

   ```bash
   npm run deploy
   ```

5. First verify the generated `qrders-web.workers.dev` address. Test customer
   menu pages, admin and waiter login, locale routes, image display, API calls,
   contact form, and real-time socket connections.

## Connect qrders.com.tr

Only after the Worker preview passes:

- In Cloudflare Dashboard, open **Workers & Pages → qrders-web → Settings → Domains & Routes**.
- Add `qrders.com.tr` as a Custom Domain. Add `www.qrders.com.tr` only if it is
  intended to serve the same frontend; configure its redirect separately if needed.
- Do not change `api.qrders.com.tr` or its DNS record.
- Keep the DigitalOcean droplet available until DNS and all production flows
  have been verified. Rollback is to restore the previous apex A record / route.

## Important notes

- The existing `/uploads/:path*` Next.js rewrite is retained and continues to
  forward media requests to the configured API origin.
- `next/image` is set to `unoptimized` so the initial migration does not
  require a Cloudflare Images binding or enable image-transformation charges.
  Images will still be delivered from their existing origins.
- The existing contact Server Action uses Resend. Its API key must be configured
  as a Worker secret before the contact form can send mail.
- Socket.IO client connections must be checked against the existing
  `api.qrders.com.tr` / Durable Object realtime endpoint; this frontend move
  does not change the realtime backend.
- OpenNext supports Next.js 16, but this repository has not yet been built or
  smoke-tested in the target Cloudflare account. Confirm the preview before
  changing production DNS.
