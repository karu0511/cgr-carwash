# CGR Carwash & Autodetailing – Booking + Admin

No dependencies. Needs Node 18+.

    set ADMIN_PASSWORD=your-password
    node server.js

- Customer site: http://localhost:3000  (no login; track with reference number `CGR-YYMMDD-XXXX`)
- Admin: http://localhost:3000/admin  (user `admin`)
- Set phone, address, hours, bays and VAT in Admin → Settings.
- Data is stored in `data/db.json` (set `DATA_DIR` to a persistent disk when hosting). Back it up.
- No SMS/email is sent automatically; staff call/message customers manually.

Hosting: needs a Node host with a persistent disk (Render, Railway, Fly.io, VPS). Not GitHub Pages.
