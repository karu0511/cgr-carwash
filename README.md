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
