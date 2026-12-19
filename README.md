# BlanketRun

**Every Blanket Counts. Every Need Matters.**

A transparent, need-based winter donation and distribution platform. It tracks donations from donor to shelter: verified inventory, explainable allocation, double-claim-proof reservations, QR-verified pickup and a delivery confirmed by the shelter's own one-time code.

> **Build status: all 5 phases complete.** Auth, roles, shelters, donations, inventory with an audit ledger, shelter needs (including the Hinglish message parser), the explainable allocation engine (weather-aware, transactional approval that creates reserved bundles), volunteer delivery with signed-QR pickup and shelter OTP confirmation, notifications, the donor timeline, the admin map, live analytics and the public impact page work end to end. See [Roadmap](#roadmap).

## Problem

In winter, shelters run short of blankets and warm clothing while donations sit untracked. Real needs are unknown, some shelters get too much while others get nothing, stock gets promised twice, and donors never learn where their items went.

## Solution

Donation → admin verification → inventory → shelter needs → explainable allocation (admin approves) → atomic reservation into bundles → volunteer pickup with signed QR → shelter-confirmed delivery (OTP) → inventory and needs update automatically → donor sees the full timeline. While a bundle is on the road the volunteer can share their live location, which the shelter, the donors of those items and admins can follow on a map until delivery is confirmed.

Four roles: **Donor**, **Admin**, **Shelter**, **Volunteer**.

## Tech stack

- **Backend:** Node.js 20+, Express, MongoDB (replica set) + Mongoose, zod, JWT, bcryptjs, helmet, cors, express-rate-limit, qrcode, nanoid
- **Frontend:** React + Vite, React Router, Tailwind CSS v4, Axios, Recharts, react-leaflet + OpenStreetMap, html5-qrcode, lucide-react
- **Tests:** Jest, Supertest, mongodb-memory-server (in-memory **replica set**, so transactions are tested for real)
- **External:** Open-Meteo forecast API (free, no key), used from Phase 3

## Architecture

```
React (Vite)  ──REST + JWT──▶  Express API (one app)  ──▶  MongoDB replica set
                                ├─ modules/auth, users, shelters, donations, inventory, needs   (M1)
                                ├─ modules/allocation                                          (M3)
                                ├─ modules/bundles, notifications                              (M4)
                                ├─ modules/analytics                                           (M2)
                                ├─ modules/tracking (live location, Server-Sent Events)
                                └─ shared/ (middleware, errors, transactions, event bus)
```

Modules talk only through each other's `index.js` exports and an in-process event bus. Details: [docs/modules.md](docs/modules.md) · [docs/api.md](docs/api.md) · [docs/database.md](docs/database.md) · [docs/allocation.md](docs/allocation.md).

## Setup

Prerequisites: Node.js 20+, and **either** Docker **or** a free MongoDB Atlas cluster.

```bash
# 1. Database (single-node replica set on localhost:27017)
docker compose up -d
#    Port 27017 already taken (e.g. a local MongoDB service)? Create a root .env with
#    MONGO_HOST_PORT=27019 and in server/.env use
#    MONGO_URI=mongodb://localhost:27019/blanketrun?directConnection=true

# 2. API
cd server
cp .env.example .env        # then fill JWT_SECRET, QR_SECRET, SEED_DEFAULT_PASSWORD
npm install
npm run seed                # wipes and recreates sample data
npm run dev                 # http://localhost:5000/api/health

# 3. Web app (new terminal)
cd client
cp .env.example .env        # optional: dev calls /api through the Vite proxy
npm install
npm run dev                 # http://localhost:5173
```

Generate secrets with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`.

### Environment variables (server)

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `MONGO_URI` | yes | | Replica-set connection string |
| `JWT_SECRET` | yes | | ≥ 32 chars. Signs login tokens |
| `QR_SECRET` | yes | | ≥ 32 chars, different from `JWT_SECRET`. Signs pickup QR codes |
| `CLIENT_URL` | | `http://localhost:5173` | Allowed CORS origin(s), comma separated |
| `PORT` | | `5000` | API port |
| `JWT_EXPIRES_IN` | | `1d` | Login session length |
| `QR_TOKEN_TTL_HOURS` | | `24` | Pickup QR expiry |
| `DELIVERY_OTP_TTL_MINUTES` | | `120` | Delivery code expiry |
| `WEATHER_MODE` | | `live` | `live` or `off` (cold-wave boost) |
| `SEED_DEFAULT_PASSWORD` | for seeding | | Password for all seeded accounts |
| `COLLECTION_CENTRE_NAME` / `_LAT` / `_LNG` | | New Delhi | Map marker and pickup point |
| `TRACKING_STALE_SECONDS` | | `90` | A shared location older than this shows as "last seen", not live |
| `OFFER_SWEEP_SECONDS` | | `300` | How often missed direct-offer collection windows are checked (0 = off) |
| `NGO_VERIFICATION_REQUIRED` | | `false` | `false`: donors find and offer to NGOs without waiting for an admin (unverified ones are labelled, admin-declined ones hidden). `true`: verified NGOs only |
| `ANALYTICS_TZ` | | `Asia/Kolkata` | Time zone for analytics days |

The API refuses to start if a required variable is missing or invalid.

## Seed accounts (sample data)

`npm run seed` creates clearly labelled sample data (`[Seed]` names, `isSeed: true`). Every account uses `SEED_DEFAULT_PASSWORD` from `server/.env`.

| Role | Email |
|---|---|
| Admin | `admin@seed.blanketrun` |
| Donors | `donor1@seed.blanketrun` … `donor3@seed.blanketrun` |
| Volunteers | `volunteer1@…` … `volunteer4@seed.blanketrun` (3 is offline) |
| Shelters | `sheltera@…`, `shelterb@…`, `shelterc@…` (verified, the allocation worked example), `shelterd@seed.blanketrun` (unverified) |

## Testing

```bash
cd server && npm test
```

The suite has 144 tests covering:
- Registration, login, password hashing (bcrypt cost 10)
- JWT validation: missing, tampered, expired, wrong secret, deleted user, role read from the DB
- RBAC on every protected route, pagination and validation
- Model invariants: non-negative inventory, append-only ledger, one active need per shelter and category, secrets never serialized
- Transaction rollback, and two concurrent transactions on the same stock (exactly one commits, the other gets 409)
- Donation verify: partial acceptance, stock + ledger in one transaction, double verify → 409, events after commit
- Inventory adjust, shelter create/verify and visibility rules, need create/update/cancel and one-active-need rule
- Hinglish need parser: categories, numbers, urgency phrases, unparsed text
- Allocation engine: the docs/allocation.md worked example (A=43, B=6, C=51), caps, pending bundles, weather thresholds, 500 random invariant cases
- Weather: off mode, 3-day minimum, 1-hour cache, API failure never blocks
- Bundles: role-based visibility, 6 volunteers claiming one bundle at once (exactly one wins), assign/unassign, cancel (stock released, attribution removed)
- QR pickup: tampered, wrong secret, expired, wrong purpose, guessed nonce, wrong volunteer, reuse after pickup, 4 simultaneous scans; every attempt logged
- OTP delivery: stable code, 5 wrong tries lock it, expiry, wrong volunteer; success distributes stock, fulfils the need, updates shelter stock, donor timeline and notifications in one go
- Notifications: own only, unread count, mark one / all read
- Allocation runs: edit limits, approve (stock reserved, bundles, FIFO donor attribution), stale detection, 5 concurrent approvals (exactly one wins), two drafts racing for the same stock
- Seed consistency: ledger sums equal inventory, history bundles fully attributed, the worked example still holds
- Analytics: admin-only routes, overview/demand/trend numbers checked against the seed, public impact has no personal data
- Live tracking: off by default, start/stop, strict updates (no posting for another volunteer), donor/shelter/volunteer/admin visibility, unrelated users see nothing, confirm/cancel/unassign end visibility, stale shown as stale, delivery works without sharing, SSE snapshots
- Direct offers to NGOs: profile/availability/admin reject, radius and city discovery (verified only, matching ranks first), offer rules (availability, open requirement, condition, deadline, drop-off, consent, one open offer, photo bytes), privacy before/after acceptance, accept reserves and feeds allocation, reject/cancel reasons, concurrent accepts, needs saved before the feature
- Direct-offer hand-over: slot rules, volunteer and staff collectors, donor code (wrong tries, lock, reissue, two submissions at once), address hidden again after collection, confirm fewer with a note, requirement and shelter stock updated, public certificate with initials only, missed window → donor decision, one extension, expiry releases the reservation, chat permissions
- Trust (G3): one review per completed offer and one reply, hidden reviews leave the rating, one open problem report, admin correction updates offer/need/stock/certificate together, NGO-reported distributions take stock atomically, document type checks and limits, insights numbers
- End to end: one API journey from registration through donation, need, allocation, claim, QR pickup, OTP delivery, donor timeline and public impact

## Demo

1. Open http://localhost:5173 and register as a Donor, Shelter or Volunteer, or log in with a seed account.
2. Each role lands on its own dashboard with its own sidebar. Wrong-role URLs redirect to your own dashboard.
3. Volunteer: toggle availability (saved to the database).
4. Admin: **Users** lists every account with role filter and pagination.
5. Everyone: **My profile** updates name and phone.
6. Donor: **Donate** → submit items → **My donations** → open the timeline.
7. Admin: **Donations** → Verify (accept fewer if some are unusable) → **Inventory** shows the new stock and ledger rows.
8. Shelter: **Shelter profile** (pick location on the map) → **Needs** → type "humein 40 kambal chahiye urgent, 15 sweater bhi" → Read my message → Save.
9. Admin: **Shelters** → Verify a new shelter. **Needs** lists active needs across shelters.
10. Admin: **Allocation** → Blankets → see the live ranking with reasons → **Generate draft** → edit a quantity → Save → **Approve & reserve**. Inventory now shows the stock as reserved and three bundles with codes are created.
11. Volunteer (`volunteer1`): **Open tasks** → Claim. Admin: **Bundles** → QR → Copy text (or show the QR). Volunteer: **Scan pickup** → camera or paste → Verify.
12. Shelter: **Incoming bundles** → "Volunteer is here: show delivery code". Volunteer: **Confirm delivery** → enter the 6 digits.
13. Donor: the bell shows "Your donation was delivered"; the donation timeline shows every step and where the items went. Admin: **Map** shows need and what is on the way.

14. Admin: **Overview** shows live stat cards and charts (deliveries per day, stock by category, demand per shelter); each chart has **Show as table**. Public: **Home** and **Transparency** show live impact totals.
15. Volunteer with a claimed task: **Dashboard** → **Start sharing location** (the browser asks for permission). The shelter's and the donor's dashboards show the volunteer live on a map; **Admin → Map** shows all live volunteers. **Stop sharing** or a confirmed delivery removes it everywhere.

16. Donor: **Find NGOs** → Near me (browser location) or By city → open an NGO → **Offer items** (photos, pickup area/address with consent, or drop-off) → **My offers**. Shelter: **Donation offers** → see area only → **Accept** (reserves the quantity; exact address appears) or **Decline** with a reason. Shelter: **Needs** → Edit → "Direct offers from donors" settings; **Shelter profile** → availability and organisation details. Admin: **Shelters** → Verify or Decline with a reason.
17. After accepting: Shelter **Donation offers → In progress** → **Schedule pickup** (pick the donor's time) → **Assign collector** (volunteer or own staff). Donor **My offers** shows a 6-digit hand-over code. Volunteer **NGO pickups** → Directions → **Enter donor's code**. Shelter **Confirm received** (fewer needs a reason). Donor gets a certificate; anyone can check it at **/certificates**. Both sides can use **Messages**; either can extend the window once.
18. Trust: donor **My offers → Rate this NGO** or **Report a problem**; NGO **Reply to review**. Shelter **Distributions** (records hand-outs, marked NGO-reported), **Insights**, and **Shelter profile → Documents**. Admin **Shelters → Docs** (accept/reject) and **Insights**; **Trust & safety** to resolve reports (optionally correct the received quantity) and hide reviews.

The timed 3-minute judging script is in [docs/demo.md](docs/demo.md).

The seed also creates 9 completed deliveries spread over the last 4 weeks (with matching ledger rows), so the charts have real history. Analytics groups days in `ANALYTICS_TZ` (default `Asia/Kolkata`).

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| 1 | Foundation: repo, models, auth, RBAC, UI shell, docs | ✅ |
| 2 | Supply: shelters, donations, inventory + ledger, needs + Hinglish parser | ✅ |
| 3 | Allocation engine, weather boost, transactional approval, double-approval tests | ✅ |
| 4 | Bundles, QR pickup, OTP handshake, notifications, donor timeline, map | ✅ |
| 5 | Analytics, public impact, polish, end-to-end test, demo script | ✅ |
| 6 | Live volunteer tracking with role-based visibility (SSE, polling fallback) | ✅ |
| G1 | Direct offers to NGOs: NGO profile and availability, discovery by radius/city, offers with photos, accept/decline/cancel, reservation against requirements | ✅ |
| G2 | Collection window + one extension, pickup slot, messages, collector, donor OTP, NGO quantity confirmation, certificate | ✅ |
| G3 | Reviews, NGO-reported distribution records, NGO analytics, admin documents and disputes | ✅ |

## Known limitations

- Phone cameras can only scan QR codes over HTTPS or on localhost. On a plain-HTTP LAN address, use the "paste code" box on the scan page (admin copies the code text from the QR dialog).
- Notifications are in-app only (bell, polled every 15 s). No SMS/email (no paid services).
- Single collection centre.
- Direct-offer windows are checked every `OFFER_SWEEP_SECONDS` by an in-process timer (one API instance assumed). Chat refreshes every 10 s (no push).
- Live tracking draws straight lines, not road routes (no free keyless routing API is reliable enough). Volunteers get an OpenStreetMap directions link instead.
- Browsers only give GPS on HTTPS or localhost, the same as the camera. The stream hub is in-process, so it assumes one API instance.

## Future scope (not in the MVP)

- AWS deployment (planned separately; the code is cloud-agnostic and fully env-configured)
- LLM-based need parser (the rule-based parser sits behind a swappable `parseNeedMessage` interface)
- Route optimisation and road routing for volunteers
- SMS / email notifications
- Multiple collection centres
