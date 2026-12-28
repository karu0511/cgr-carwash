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
