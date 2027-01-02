# CGR Carwash & Autodetailing – Booking + Admin

Customer site (no login, track by reference `CGR-YYMMDD-XXXX`) and admin at `/admin`.
No SMS/email is sent automatically; staff call customers manually.

## Run locally (no setup, data in `data/db.json`)

    set ADMIN_PASSWORD=your-password
    node server.js

## Publish free: Netlify (site) + Supabase (database)

1. Supabase: create a free project. SQL Editor → run `supabase.sql`.
   Project Settings → API: copy the Project URL and the `service_role` key.
2. Netlify: Add new site → Import from GitHub → `cgr-carwash` (settings are read from `netlify.toml`).
   Site configuration → Environment variables:
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_SERVICE_KEY` = service_role key (keep secret)
   - `ADMIN_PASSWORD` = your admin password (first login: user `admin`)
   - `SESSION_SECRET` = any long random text
3. Deploy. Then set phone, address, hours, bays and VAT in Admin → Settings.

The admin page and tracking page refresh by polling every 15–20 seconds.

## Newer features
- Promo codes, editable home service fee, itemized invoice
- Anti-fake-booking: PH mobile validation, honeypot, max 2 pending per number, blocked numbers, 4-month date window
- Map pins (shop link in Settings; customer 'Pin my location' for home service)
- Quick replies for staff, customer reviews, before/after photos (Supabase Storage bucket cgr-photos, auto-created), installable admin PWA, delete booking


## Receipt, deposits, reminders
- **Print receipt**: the invoice's Print button gives a clean white receipt with logo, shop details and customer.
- **Deposits**: Settings > set Deposit % and payment instructions (e.g. GCash). Customers see the deposit due on the track page; staff record it with one click.
- **Reminders** page: tomorrow's and today's bookings with SMS/Copy and a Reminded mark.

## Service editor and admin refresh
- Admin > Services: edit name, group, tagline, description, inclusions, notes, prices, hours, Popular badge; add or delete services. Description and inclusions show on the Services page and on invoices.
- Admin design refresh: grouped sidebar, status-colored rows, attention strip, booking progress steps, 5-tab mobile bar. PWA icons now use the CGR logo.

## Pre-inspection checklist
- Admin > booking > Pre-inspection: 30-item Good/Moderate/Poor checklist, damage pins on a car diagram that adapts to Sedan, Hatchback, SUV, Pickup or Van, notes, recommendations, finger signatures, lock after signing, print/PDF.

Pre-inspection is optional: turn it on/off in Settings, and choose per inspection (default set in Settings) whether the customer sees a summary on their track page.

## Customer accounts & loyalty card

Booking and tracking never require an account. Customers can optionally sign in (Google or Apple, no passwords or SMS) at **/account** to get a loyalty card, see their bookings and share a referral code.

### Set up Google sign-in
1. Google Cloud Console, APIs & Services, Credentials, Create credentials, **OAuth client ID**, type *Web application*.
2. Add the authorized JavaScript origin `https://cgr-carwash-autodetailing.netlify.app` (plus `http://localhost:4400` for local tests).
3. Paste the client ID in **Admin, Settings, Customer sign-in & loyalty** (or set env `GOOGLE_CLIENT_ID`).

### Set up Apple sign-in
1. Apple Developer, Identifiers, create an **App ID** with Sign in with Apple, then a **Services ID** (this is the client ID).
2. Configure the Services ID: domain `cgr-carwash-autodetailing.netlify.app`, return URL `https://cgr-carwash-autodetailing.netlify.app/account`.
3. Paste the Services ID in Admin Settings (or env `APPLE_CLIENT_ID`).

Each button only shows when its ID is configured. For local end-to-end tests only, start with `CGR_DEV_LOGIN=1` to enable `POST /api/auth/dev` (never set this in production).

### Set up email sign-in (free, no password)
Customers type their email, get a 6-digit code (valid 10 minutes) and are signed in. It works without Google or Apple. Pick one provider:

- **Brevo** (free, 300 emails/day): create an account at brevo.com, add and verify a sender (Senders, Domains & Dedicated IPs), then create an API key under SMTP & API.
- **Resend** (free, 3000 emails/month): create an account at resend.com, verify your domain (or use the test sender while trying it out), then create an API key.

Then paste the provider, API key and from address in **Admin > Settings > Email sign-in** (use **Send test email** to check), or set the Netlify environment variables `EMAIL_PROVIDER` (`brevo` or `resend`), `EMAIL_API_KEY` and `EMAIL_FROM` (for example `CGR Carwash <hello@yourdomain.com>`). Settings saved in the admin override the environment variables. The API key is never shown again (only `****abcd`). Locally, with `CGR_DEV_LOGIN=1` and no provider, the code is printed in the server console.

My bookings only lists bookings made with the account or with the same verified email. A phone number alone never reveals bookings.

### Loyalty
- Every booking moved to *Completed* (or a walk-in created as completed) gives the owning customer 1 stamp, once. Bookings are matched to an account by the booking's account, the account email, or the mobile number saved in the account profile.
- Goal, reward text, terms and on/off are editable in **Admin, Loyalty** and Settings.
- **Referrals:** each customer has a code like `CGR-AB12C` and an invite link `/book?ref=CODE`. When a new friend's first booking is completed, both get +1 stamp.
- **Redeem:** in Admin, Loyalty, open a card (search, or scan the customer's QR with the Scan QR button or a phone camera) and press Redeem when stamps reach the goal. On a booking page, *Redeem on this invoice* takes the reward off the Interior Detailing line.
- The QR code is generated locally (`public/qr.js`), no external service.
