# Gym desk

Gym management for Indian gyms: members, plans, payments and dues, WhatsApp reminders, check-in, an owner dashboard and staff logins. Next.js and Supabase.

## Run it locally

Needs Node 22 and Docker.

```bash
npm install
npx supabase start
cp .env.example .env.local   # fill in the keys from: npx supabase status
npm run demo                 # optional sample gym, prints its logins
npm run dev
```

`npm test` checks that gyms cannot reach each other's data, and that money, dates and roles behave. It needs the local Supabase running and refuses to run against a hosted one. `npm run typecheck` checks types.

## How it is put together

- `supabase/migrations`: tables, access rules, then functions. **The rules live here, not in the web app.** Every row has a `gym_id`, row-level security blocks other gyms, and every change to money, plan dates or attendance goes through a function that checks the caller's role.
- `app/actions.ts`: every form submission. It checks input and calls the database as the signed-in person.
- `lib/supabase.ts`: `adminClient()` skips all database rules. It is only for creating staff logins and setting their passwords.
- `lib/messages.ts`: WhatsApp texts in English and Hindi.

`tests/isolation.test.ts` finds tables and functions by itself. If you add a table, give it `gym_id`, row-level security, and a gym A row in the test's setup, or the test fails.

## Rules worth knowing

- Money is in paise. Dates are Indian dates, and a plan's last day still counts.
- Payments are never deleted. Editing or removing one needs a reason, and the database logs it for the owner.
- A receptionist can change payments but cannot see the log or backdate a payment.
- Freezing saves the remaining days, and unfreezing also moves any plan already bought for later.
- Transferring a plan moves its days. Unpaid dues stay with the original member.
- With a GSTIN set, prices are treated as including GST and each payment gets a tax invoice.

## Put it online

1. Create a Supabase project, then `npx supabase link` and `npx supabase db push`.
2. In Supabase Auth settings, set the site URL and a minimum password length of 8.
3. In Render, choose New > Blueprint and pick this repository. `render.yaml` holds the settings; Render asks for `SUPABASE_SECRET_KEY`. Change the two Supabase values there if you use another project. With your own domain, also set `APP_URL` to it.
4. Pushes to `main` go live automatically. Database changes do not: apply new migrations before pushing code that needs them.

## Not built yet

Phone OTP sign-up and free trial, subscription tiers and billing, platform admin panel, branches, automatic WhatsApp or SMS, password reset by email, Excel import, data export, offline mode, Hindi screens.
