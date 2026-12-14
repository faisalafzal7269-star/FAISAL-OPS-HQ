# Faisal Operations HQ

Private, self-hosted operations app for Curvay (`curvay.com`), The Drenn (`thedrenn.co.uk`), and BLANK19 (`blank19.com`). Phase 1 is the customer-support inbox and the encrypted connections vault. Later phases (product listing, P&L, research, store technician) are visible as previews and do not change any store.

The app runs on your own Vercel project and your own Postgres. It does not depend on a third-party operations SaaS. Gmail, Shopify, PayPal, CJ, Google Ads, and the optional model provider are called with credentials you store yourself.

## What works in Phase 1

- Owner-only Google sign-in. `OWNER_EMAIL` is the only account that can open the HQ. Anyone else gets an Access Denied screen.
- Demo mode, so you can click through the real UI on Vercel before any keys exist.
- Store switcher for Curvay, The Drenn, and BLANK19, plus adding another store.
- Three-pane support inbox: urgency queue, editable brand-aware draft, Shopify order context, and an AI command box.
- Curvay replies in the customer's language (German, Spanish, or English), with an English preview that is not sent. The voice is "we". Size returns offer **110% store credit** with no currency amount. Quality complaints ask for photos. In-transit orders are not treated as returns.
- The Drenn replies as Jamie from `hello@thedrenn.co.uk`, with delivery reassurance aimed at avoiding chargebacks.
- BLANK19 is the US streetwear store (`blank19.com`, `hello@blank19.com`, Shopify admin `blank19-t3p1nd4r.myshopify.com`). Demo orders are in USD. Size issues are exchanges, not Curvay’s 110% store credit.
- Per-store Gmail, Shopify, CJ, and PayPal credentials, plus one shared Google Ads MCC card. Secrets are encrypted with AES-256-GCM and are never returned to the browser.

## Demo mode

Demo mode is on when any of these is true:

- `DEMO_MODE=true`
- `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` are missing
- `DATABASE_URL` is missing or still the `db.invalid` placeholder

A banner stays on screen. You can switch stores, filter the inbox, edit drafts, run the quick actions, and open the send confirmation. Nothing is emailed, and keys are not written to Postgres. The first `npm install` creates a local `.env` with that placeholder if you do not have one yet.

## Local preview

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). You should land in the Curvay inbox with sample tickets. No database is required for that preview.

## Deploy on Vercel

1. Push this repo and import it in Vercel. Framework preset: Next.js. Install command: `npm install` (the postinstall generates Prisma Client even when `DATABASE_URL` is still empty).
2. Deploy once with no secrets. The preview banner should appear and the sample inbox should be clickable.
3. Create a Postgres database (below) and set the env vars in **Project → Settings → Environment Variables**.
4. Redeploy. Vercel reads env vars at build time, so changing them requires a new deployment.
5. When Google OAuth and the real database URL are both set, set `DEMO_MODE=false` and redeploy. Only `OWNER_EMAIL` can sign in after that.

### Postgres on Supabase or Neon

**Neon**

1. Create a project and copy the pooled connection string.
2. Set it as `DATABASE_URL`.

**Supabase**

1. Create a project. In **Connect**, copy the direct connection (host port **5432**) for schema setup.
2. Set that as `DATABASE_URL` and run the commands below.
3. For the Vercel runtime you can switch `DATABASE_URL` to the transaction pooler (port **6543**) and append `?pgbouncer=true&connection_limit=1`. Use the direct URL again if you re-run `prisma db push`.

Then, from your machine, with the real `DATABASE_URL` in `.env`:

```bash
npx prisma db push
npm run db:seed
```

The seed loads the same sample tickets as demo mode, including BLANK19’s USD streetwear orders, and removes Valden Atelier and Noa Paris if an earlier seed created them. Re-running it resets the sample tickets. Stores you added yourself are left in place. The first request against a database that is missing Curvay or BLANK19 loads the sample stores.

### Encryption key

```bash
openssl rand -hex 32
```

Put the result in `ENCRYPTION_KEY`. It must be 64 hex characters. If you change it later, previously saved credentials cannot be decrypted.

### Owner Google sign-in

This login is only for opening the HQ. It is not the Gmail token used to read or send store mail.

1. In Google Cloud, create an OAuth client of type **Web application**.
2. Authorized redirect URI: `https://YOUR-DOMAIN/api/auth/callback/google` and, for local, `http://localhost:3000/api/auth/callback/google`.
3. If the consent screen is in testing, add the owner Gmail as a test user.
4. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `OWNER_EMAIL` to that Gmail.
5. Set `AUTH_SECRET` from `openssl rand -base64 32`.

### Per-store APIs

Open **Connections & MCC**, pick the store, and save each card. Values are masked after save. Leave a secret field blank to keep the one already stored.

**Gmail (per store)**

Use **Connect with Google** on the store's Gmail card. That flow uses the same Google Cloud OAuth client as HQ sign-in (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`) but it is not the owner login: any Google account can be connected, including `curvayofficial@gmail.com`, `thedrennstore@gmail.com`, and the BLANK19 inbox.

Add this authorized redirect URI on that OAuth client:

`https://faisal-ops-hq.vercel.app/api/connections/gmail/callback`

For local development also add `http://localhost:3000/api/connections/gmail/callback`. The live redirect is `AUTH_URL` plus `/api/connections/gmail/callback`. If `AUTH_URL` is the production origin, that production URI is the one Google must accept.

In the same Google Cloud project, enable the **Gmail API** and the **Google Ads API**. On the OAuth consent screen add the scopes `openid`, `email`, `https://www.googleapis.com/auth/gmail.readonly`, `https://www.googleapis.com/auth/gmail.send`, `https://www.googleapis.com/auth/gmail.modify`, `https://www.googleapis.com/auth/gmail.settings.basic`, and `https://www.googleapis.com/auth/adwords`. While the app is in Testing, add every brand inbox (and the owner Gmail) as a test user. Those Gmail and Ads scopes are restricted, so a published app needs Google's verification before accounts outside the test-user list can grant them.

After connect, and on **Test connection**, the HQ checks `users.settings.sendAs.list` for the store alias (`hello@curvay.co.uk`, `hello@thedrenn.co.uk`, or `hello@blank19.com`). The card shows **Sends as** that alias when it is verified, or a warning when it is missing. Customer mail is refused unless that alias is verified, and it is never sent from the `@gmail.com` mailbox. The From header uses the alias display name, for example `Curvay <hello@curvay.co.uk>`, and the reply stays on the same thread.

The same consent stores the refresh token on that store's Google Ads card. The card shows **Connected via Google** and the address. Customer ID and login customer ID (MCC) are saved there. A developer token is optional: Google retired developer tokens on 9 September 2026 and ignores the header. Access follows the Cloud project that owns the OAuth client. **Test** calls `customers:listAccessibleCustomers`, then a query for the account name and yesterday's cost on that customer ID. The API version defaults to `v26` (`GOOGLE_ADS_API_VERSION` overrides it). Errors such as `PERMISSION_DENIED` stay on the card.

The card shows **Connected as** the Google address that granted access. The sender alias stays editable and defaults to `hello@curvay.co.uk`, `hello@thedrenn.co.uk`, and `hello@blank19.com`. A saved BLANK19 Gmail connection with an empty sender is filled with `hello@blank19.com`. The alias must exist as a verified Gmail "Send mail as" address. **Sync inbox now** pulls recent threads. Manual client ID, secret, and refresh token remain under **Advanced**.

**Shopify**

New apps are created in the [Dev Dashboard](https://dev.shopify.com). Shopify no longer issues a permanent Admin API token for those apps. Save the shop domain (`*.myshopify.com`), the app client ID, and the client secret. The HQ posts `grant_type=client_credentials` to `https://{shop}.myshopify.com/admin/oauth/access_token`, caches the access token until about five minutes before it expires, and refreshes it once if Shopify returns 401. The client secret and the access token stay on the server.

The three stores already have domains filled in when the column is empty: Curvay `thecurvay.myshopify.com`, The Drenn `thedrenn-cnftwdyz.myshopify.com`, BLANK19 `blank19-t3p1nd4r.myshopify.com`.

Grant `read_orders` for the inbox, and `read_products` for the uploader. Dispute evidence also needs `read_shopify_payments_dispute_evidences` and `write_shopify_payments_dispute_evidences`. Those are set on the app version in the Dev Dashboard, then approved once on each store. HQ does not send a scope list when it exchanges the client credentials, and it does not rotate the client secret. **Test connection** loads the shop name and reports how many scopes the new token includes.

A legacy custom app can still use a permanent Admin API access token in the optional field. If that token is saved, it is used instead of the client-credentials exchange.

If Shopify rejects the API version, set `SHOPIFY_API_VERSION` to the current quarterly version (`YYYY-01`, `YYYY-04`, `YYYY-07`, or `YYYY-10`).

**CJ Dropshipping**

There is one CJ account for every store. Saving the API key with **Use for all stores** (on by default) copies that encrypted key onto each store. It is stored for Phase 2 cost of goods and is not used by the inbox. **Test connection** asks CJ to accept the key.

**PayPal**

PayPal is only used for Curvay. The card is marked "Not used" on The Drenn and BLANK19. For Curvay, create a REST app in the PayPal developer dashboard. Save the client ID, secret, and Live or Sandbox. **Test connection** requests an access token and does not return it to the browser.

**Google Ads MCC (shared)**

One card for every store:

- Manager account ID, formatted `XXX-XXX-XXXX`
- Developer token from the Google Ads API center
- OAuth client and a refresh token with the `https://www.googleapis.com/auth/adwords` scope
- A child customer ID for each store

Which conversion actions are primary or secondary is configured in the Google Ads UI. This HQ does not change that.

### Optional model

Set `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`. If both are set, OpenAI is used unless `AI_PROVIDER=anthropic`. The command box and **Regenerate draft** then call that provider with the same brand rules. If the model is missing, errors, or breaks a rule (currency amount, "I" on Curvay, origin talk), the HQ uses the built-in policy draft instead.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Local preview |
| `npm run build` | Generate Prisma Client and build Next.js |
| `npx tsc --noEmit` | Typecheck |
| `npm run check` | Policy checks for the support drafts, plus an encryption roundtrip |
| `npx prisma db push` | Create the tables on Postgres |
| `npm run db:seed` | Load sample stores and tickets |

## Security

- Store secrets are encrypted before insert. API responses contain masks such as `abc••••yz`, never the token.
- Send uses the customer address on the ticket and the store's sender alias. The confirmation modal is what gets sent.
- Demo mode is the only time sign-in is skipped. Do not leave `DEMO_MODE=true` once the owner login works.
- Outside demo mode, every page except `/login`, `/access-denied`, and `/api/*` redirects to `/login` unless the session email is `OWNER_EMAIL`. Data APIs still return 401.
- Outside demo mode the app only creates missing store rows. It does not load sample tickets and it does not delete other stores.
- There is no delete button for stores or campaigns. Sample data uses `@example.com` addresses.

## Layout

- `prisma/schema.prisma` — stores, encrypted connections, shared MCC secret, tickets, messages
- `prisma/seed.ts` — sample Curvay and The Drenn conversations
- `src/lib/crypto.ts` — AES-256-GCM
- `src/lib/drafter.ts` — Curvay and Jamie reply rules
- `src/app/api` — auth, stores, connections, tickets, Gmail sync/send, Shopify order lookup, AI command
