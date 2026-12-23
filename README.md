# Christmas Gift Draw — Cloudflare Pages + Workers + D1

This version removes Supabase completely. It uses:
- Cloudflare Pages for the static frontend
- A Pages Function (`functions/api/[[path]].js`) for the backend
- Cloudflare D1 for persistent data
- An owner password stored as a Cloudflare secret
- A random invitation code for givers (no email or giver account)

## Features
- Owner password login (no email authentication)
- Create/update one wishlist
- Add gifts manually with LKR price and optional product URL
- Share a giver code and invitation link
- Givers enter a budget and draw random gifts
- Reservation is performed in the database, so a gift cannot be drawn twice
- Each draw session's total is checked against its budget
- Owner's selection activity is hidden in the dashboard until explicitly revealed
- Responsive interface and Enter-key support

## Deploy (recommended: Cloudflare Pages with Functions)

### 1. Create D1 database
In Cloudflare Dashboard:
1. Go to **Workers & Pages → D1 SQL Database → Create database**.
2. Name it `christmas-gift-draw-db`.
3. Open the database's **Console** and run all SQL from `schema.sql`.

### 2. Put files in a GitHub repository
Create a repository and upload:
- `public/index.html`
- `functions/api/[[path]].js`
- `schema.sql` (for reference; do not put schema in public)
- `wrangler.toml`

The folder structure must be:
```
public/
  index.html
functions/
  api/
    [[path]].js
schema.sql
wrangler.toml
```

### 3. Connect Pages
1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git.
2. Select the repository.
3. Framework preset: **None**.
4. Build command: leave blank.
5. Build output directory: `public`.
6. Deploy.

### 4. Bind D1 to the Pages project
Pages project → Settings → Functions → D1 database bindings:
- Variable name: `DB`
- D1 database: `christmas-gift-draw-db`

Save and redeploy.

### 5. Set owner password
Pages project → Settings → Variables and Secrets → Add:
- Type: Secret
- Name: `OWNER_PASSWORD`
- Value: choose a long, unique password

Save and redeploy. Do not put the password in `index.html`, GitHub, or wrangler config.

### 6. Use the app
Open the Pages URL. Sign in as owner, create your wishlist, add gifts and share the generated access code/link. Givers open the link, enter a budget and draw.

## Important security notes
- The owner password is checked only on the Worker; it is not embedded in frontend code.
- Owner API sessions are random tokens; only their SHA-256 hashes are stored in D1. Sessions expire after 7 days.
- Giver draw tokens are also random and stored hashed. The invitation code is intended to be shared with gift givers; anyone with it can create a draw.
- Keep the invitation code private to the intended group. Regenerating it invalidates old invitation links.
- Gift reservation is performed with an atomic SQL update and a unique reservation key, preventing the same gift from being allocated twice.
- The owner dashboard hides the selection list by default. The owner can reveal it manually.
- This is a small private event app, not a high-assurance identity platform. Use a strong owner password and do not reuse an important password.

## Notes
- The application stores prices as entered. It does not scrape product URLs for prices because many shops block automated requests or render prices dynamically. Enter the price manually.
- The D1 free tier has usage limits; check Cloudflare's current plan limits before large-scale use.
