# API contract

Base URL: `/api`. JSON only. Authenticated routes need `Authorization: Bearer <token>` (JWT, 1 day).

**Status legend:** ✅ implemented (Phases 1–5). Every route below is built.

## Conventions

```jsonc
// success
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 20, "total": 42, "totalPages": 3 } }
// error
{ "success": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "…", "details": [ ] } }
```

- Bodies are validated with zod. **Unknown fields are rejected** (400 `VALIDATION_ERROR`, `details: [{ path, message }]`).
- List endpoints accept `?page=` (≥ 1) and `?limit=` (1–100, default 20) and return `meta`.
- Ids are 24-char hex ObjectIds (400 `VALIDATION_ERROR`/`INVALID_ID` otherwise).
- Concurrency: a request that loses a race returns **409** with a specific code (`ALREADY_PROCESSED`, `ALREADY_CLAIMED`, `INSUFFICIENT_STOCK`, `CONCURRENT_MODIFICATION`), never 500.
- Secrets never appear in responses: `passwordHash`, `qrNonce`, `deliveryOtpHash`.
- All error codes: `server/src/shared/utils/codes.js`.

Generic errors on any route: 400 `VALIDATION_ERROR`/`INVALID_JSON`, 401 `UNAUTHORIZED`/`TOKEN_INVALID`/`TOKEN_EXPIRED`, 403 `FORBIDDEN`/`ACCOUNT_DISABLED`, 404 `NOT_FOUND`/`ROUTE_NOT_FOUND`, 413 `PAYLOAD_TOO_LARGE`, 429 `RATE_LIMITED`, 500 `INTERNAL_ERROR`.

---

## Health
| | Method | Path | Auth | Response |
|---|---|---|---|---|
| ✅ | GET | `/health` | public | `{ status: "ok", time }` |

## Auth (M1)
| | Method | Path | Auth | Body | Response / errors |
|---|---|---|---|---|---|
| ✅ | POST | `/auth/register` | public, rate limited | `{ name, email, password (8–72), role: DONOR\|SHELTER\|VOLUNTEER, phone? }` | 201 `{ token, user }` · 409 `EMAIL_TAKEN` · ADMIN role → 400 |
| ✅ | POST | `/auth/login` | public, rate limited (20/15 min) | `{ email, password }` | `{ token, user }` · 401 `INVALID_CREDENTIALS` · 403 `ACCOUNT_DISABLED` |
| ✅ | GET | `/auth/me` | any | | `user` |

`user` = `{ _id, name, email, role, phone?, shelterId, isAvailable, isActive, isSeed, createdAt, updatedAt }`

## Users (M1)
| | Method | Path | Auth | Body / query | Response |
|---|---|---|---|---|---|
| ✅ | PATCH | `/users/me` | any | `{ name?, phone? }` (≥ 1 field) | `user` |
| ✅ | PATCH | `/users/me/availability` | VOLUNTEER | `{ isAvailable: boolean }` | `user` |
| ✅ | GET | `/users` | ADMIN | `?role=&page=&limit=` | `user[]` + meta |

## Shelters (M1)
| | Method | Path | Auth | Body / notes |
|---|---|---|---|---|
| ✅ | POST | `/shelters` | SHELTER | `{ name, address, location: { lat, lng }, peopleServed, urgency? }`. One per user (409 `SHELTER_EXISTS`). Starts `verified: false`. Links `user.shelterId` |
| ✅ | GET | `/shelters` | ADMIN: all · others: verified only, limited fields (`_id, name, location, urgency`) | `?verified=&page=&limit=` |
| ✅ | GET | `/shelters/:id` | ADMIN, owner | full shelter |
| ✅ | PATCH | `/shelters/:id` | owner, ADMIN | `{ name?, address?, location?, peopleServed?, urgency?, city?, description?, donationAvailability?: ACCEPTING\|PAUSED\|NOT_ACCEPTING, availabilityNote?, organization?: { registrationNumber?, organizationType?, representativeName?, contactEmail? } }` (the same optional fields are accepted on POST) |
| ✅ | POST | `/shelters/:id/verify` | ADMIN | sets `verified, verifiedBy, verifiedAt, verificationScope` (what verification covers, shown to donors) |
| ✅ | POST | `/shelters/:id/reject` | ADMIN | `{ reason }`: declines or withdraws verification; the shelter sees `verificationRejectedReason` |

## Donations (M1)
| | Method | Path | Auth | Body / notes |
|---|---|---|---|---|
| ✅ | POST | `/donations` | DONOR | `{ items: [{ category, quantity ≥ 1, condition }], pickupAddress?, pickupLocation?: { lat, lng } }` → 201 donation (PENDING) |
| ✅ | GET | `/donations` | DONOR: own · ADMIN: all | `?status=&page=&limit=` |
| ✅ | GET | `/donations/:id/timeline` | owner DONOR, ADMIN | `{ donation, entries: [{ type, title, at, bundleCode?, shelterName?, quantity? }], distributionAvailable }` (uses `bundles.getDonationTimeline`; `distribution` lists the confirmed bundles that used this donation) |
| ✅ | POST | `/donations/:id/verify` | ADMIN | `{ acceptedItems: [{ category, quantity ≥ 0 }] }`. Each ≤ offered (400 `ACCEPTED_EXCEEDS_OFFERED`). Only PENDING (409 `DONATION_ALREADY_PROCESSED`). Transaction: inventory `available += qty`, ledger `DONATION_IN`. Emits `donation.verified`, `inventory.changed` |
| ✅ | POST | `/donations/:id/reject` | ADMIN | `{ reason }` |

## Inventory (M1)
| | Method | Path | Auth | Notes |
|---|---|---|---|---|
| ✅ | GET | `/inventory` | ADMIN | `[{ category, available, reserved, distributed }]` |
| ✅ | GET | `/inventory/ledger` | ADMIN | `?category=&type=&page=&limit=`, newest first |
| ✅ | POST | `/inventory/adjust` | ADMIN | `{ category, delta (≠ 0), note (required) }`. Cannot go below 0 (409 `INSUFFICIENT_STOCK`). Ledger `ADJUST` |

## Needs (M1)
| | Method | Path | Auth | Notes |
|---|---|---|---|---|
| ✅ | POST | `/needs` | SHELTER (shelter must exist) | `{ category, quantityNeeded ≥ 1, urgency, note?, source?: FORM\|MESSAGE, rawMessage? }`. 409 `NEED_EXISTS` if an active need for that category exists (edit it instead). Emits `need.updated` |
| ✅ | PATCH | `/needs/:id` | SHELTER owner | `{ quantityNeeded?, urgency?, note?, status?: CANCELLED }`. Lowering to ≤ fulfilled marks it FULFILLED. Records old→new in history. 409 `NEED_CLOSED` if fulfilled/cancelled. Emits `need.updated` |
| | | | | Both POST and PATCH also take the direct-offer settings: `acceptingOffers?, acceptedConditions?: [NEW\|GOOD\|USABLE], deadline?: date\|null, unit?: pieces\|pairs\|sets, minOfferQty?, maxPickupKm?: number\|null, dropOffAllowed?`. `reservedQty` (accepted offers) is read-only |
| ✅ | GET | `/needs` | ADMIN: all · SHELTER: own | `?status=&category=&page=&limit=` |
| ✅ | POST | `/needs/parse` | SHELTER | `{ text }` → `{ items: [{ category, quantityNeeded, urgency }], confidence (0–1), unparsed }`. Not saved |

## Allocation (M3)
| | Method | Path | Auth | Notes |
|---|---|---|---|---|
| ✅ | GET | `/allocations/priority?category=` | ADMIN | live ranking preview: `{ category, stock, weather: { source, applied }, lines }` (not saved) |
| ✅ | POST | `/allocations/generate` | ADMIN | `{ category }` → 201 DRAFT run (older drafts of the category become STALE). 409 `NOTHING_TO_ALLOCATE` if no stock or no unmet need |
| ✅ | GET | `/allocations` | ADMIN | `?category=&status=&page=&limit=`, newest first, each with `shelters` and `totalQty` |
| ✅ | GET | `/allocations/:id` | ADMIN | run with lines and shelter names, `currentStock`, and `bundles` once approved |
| ✅ | PATCH | `/allocations/:id/lines` | ADMIN | `{ lines: [{ shelterId, finalQty ≥ 0 }] }`. 400 `QTY_EXCEEDS_UNMET` / `QTY_EXCEEDS_STOCK`. 409 `STALE_ALLOCATION` if not DRAFT |
| ✅ | POST | `/allocations/:id/approve` | ADMIN | transaction (see allocation.md) → `{ run, bundles }`. 400 if every quantity is 0. 409 `ALREADY_PROCESSED` / `STALE_ALLOCATION` / `INSUFFICIENT_STOCK` / `CONCURRENT_MODIFICATION` |
| ✅ | POST | `/allocations/:id/discard` | ADMIN | DRAFT/STALE → DISCARDED |

## Bundles (M4)
| | Method | Path | Auth | Notes |
|---|---|---|---|---|
| ✅ | GET | `/bundles` | ADMIN: all · VOLUNTEER: own, or open tasks with `?open=true` (RESERVED, unassigned, oldest first) · SHELTER: own | `?status=A,B&category=&page=&limit=`; shelter (name, address, location) and volunteer (name, phone) populated |
| ✅ | GET | `/bundles/:id` | same filter (others get 404) | bundle + statusHistory; ADMIN also gets `verificationLogs` |
| ✅ | POST | `/bundles/:id/claim` | VOLUNTEER (`isAvailable`, else 403 `VOLUNTEER_UNAVAILABLE`) | atomic RESERVED + no volunteer → ASSIGNED. 409 `ALREADY_CLAIMED` |
| ✅ | POST | `/bundles/:id/assign` | ADMIN | `{ volunteerId }`, same atomic condition; the volunteer must be available (403 `VOLUNTEER_UNAVAILABLE`) |
| ✅ | POST | `/bundles/:id/unassign` | ADMIN | ASSIGNED → RESERVED (open again). Else 409 `INVALID_BUNDLE_STATE` |
| ✅ | POST | `/bundles/:id/cancel` | ADMIN | `{ reason }`. RESERVED/ASSIGNED → CANCELLED. `releaseStock`, attributions removed. 409 `INVALID_BUNDLE_STATE` |
| ✅ | GET | `/bundles/:id/qr` | ADMIN, RESERVED/ASSIGNED only | `{ code, qrDataUrl, payload, expiresAt }` (`payload` = the token text for the paste fallback). Payload = JWT `{ bid, nonce, purpose: "PICKUP", exp }` signed with `QR_SECRET` (TTL `QR_TOKEN_TTL_HOURS`) |
| ✅ | POST | `/bundles/verify-pickup` | VOLUNTEER, rate limited | `{ qrPayload }`. Errors: `QR_INVALID`, `QR_EXPIRED`, `QR_WRONG_PURPOSE`, `QR_REUSED`, `WRONG_VOLUNTEER`, `INVALID_BUNDLE_STATE`. Statuses: 400 for invalid/expired/wrong purpose, 409 reused/state, 403 wrong volunteer. Success: PICKED_UP, nonce rotated, OTP issued. Every attempt logged |
| ✅ | GET | `/bundles/:id/delivery-otp` | SHELTER owner, PICKED_UP | `{ otp, expiresAt, attemptsLeft }`. Same code on every call until it expires; a new one after expiry or lock. Only a hash is stored (the code is HMAC-derived from bundle id + expiry) |
| ✅ | POST | `/bundles/:id/confirm-delivery` | assigned VOLUNTEER, rate limited | `{ otp }`. 5 attempts then 423 `OTP_LOCKED`. Errors 400 `OTP_INVALID` (`details.attemptsLeft`), 400 `OTP_EXPIRED`, 403 `WRONG_VOLUNTEER`. Success transaction: CONFIRMED, `distributeStock`, `applyNeedFulfillment`, `recordShelterDelivery`, stale runs |

## Tracking (live volunteer location)
Location sharing is **off by default**; only the volunteer can start it, and only while carrying a bundle (`ASSIGNED` or `PICKED_UP`). Access is decided on the server from current bundle state: a donor sees bundles containing items attributed to their donations, a shelter sees bundles coming to it, a volunteer sees their own tasks, an admin sees all bundles in transit. Anything else returns an empty list or 404. Visibility ends at once on confirm, cancel or unassign. Nothing is public.

| | Method | Path | Auth | Body / response |
|---|---|---|---|---|
| ✅ | POST | `/tracking/start` | VOLUNTEER | `{}` → my-location. 409 `NO_ACTIVE_DELIVERY` if nothing is in transit |
| ✅ | POST | `/tracking/update` | VOLUNTEER, 60 per 5 min | `{ lat, lng, accuracy? }` (strict: no volunteer or bundle ids accepted) → `{ sharing: true, activeDeliveries, lastUpdatedAt }`. With no delivery left → `{ sharing: false, reason: "NO_ACTIVE_DELIVERY" }` (the app stops). 409 `SHARING_NOT_STARTED` if sharing is off |
| ✅ | POST | `/tracking/stop` | VOLUNTEER | `{}` → coordinates removed, viewers see `OFF` |
| ✅ | GET | `/tracking/my-location` | VOLUNTEER | `{ sharing, state, location, lastUpdatedAt, activeDeliveries, staleAfterSeconds }` |
| ✅ | GET | `/tracking/visible` | any role | `[view]` for every bundle this user may follow |
| ✅ | GET | `/tracking/bundle/:bundleId` | any role | one `view`, or 404 |
| ✅ | GET | `/tracking/stream` | any role, `Authorization` header | Server-Sent Events. `event: snapshot` with `{ views, serverTime }` on connect, on every relevant change and every 20 s. The client falls back to polling `/visible` every 15 s if the stream drops |

`view` = `{ bundleId, code, category, quantity, status, pickup: { name, location }, shelter: { id, name, address (not for donors), location }, volunteer: { name (first name only for donors), sharing: LIVE | STALE | WAITING | OFF, location: { lat, lng, accuracy } | null, lastUpdatedAt }, distanceKm: { toShelter, toPickup } | null, staleAfterSeconds }`.
`LIVE` = updated within `TRACKING_STALE_SECONDS` (default 90). `STALE` = older; shown as "last seen", never as live. `WAITING` = sharing on, no GPS fix yet. `OFF` = not sharing: no coordinates are returned. Pickup is the collection centre (where the QR is scanned); donor home addresses are never shown. Distances are straight-line, not road distances.

## Direct offers to NGOs (GiveLoop flow, G1)
A donor gives straight to one verified NGO/shelter against one of its requirements (a need with `acceptingOffers`). An offer is never stock and never goes through allocation. When the NGO accepts, `min(quantity, remaining)` is added to the need's `reservedQty` (remaining = needed − received − already reserved − pending bundles), so allocation counts it as already on the way. A 3-day collection window starts. Nothing ever moves automatically to another NGO.

| | Method | Path | Auth | Body / notes |
|---|---|---|---|---|
| ✅ | GET | `/discover/settings` | any role | `{ ngoVerificationRequired }` (env `NGO_VERIFICATION_REQUIRED`) |
| ✅ | GET | `/discover/cities` | any role | cities of discoverable shelters |
| ✅ | GET | `/discover/ngos` | any role | `?lat=&lng=&radiusKm=5\|10\|25\|50` or `?city=`, plus `category?, condition?`. Discoverable = verified, or (when `NGO_VERIFICATION_REQUIRED=false`, the default) not declined by an admin; each card has `verified`. Offers follow the same rule. Ranking: matches your item → accepting → has open requirements → urgency → distance. `meta: { total, outsideScope }` |
| ✅ | GET | `/discover/ngos/:id` | any role | public profile: description, verification scope, requirements (`received, onTheWay, remaining, openForOffers`…), `record` counted by the platform (completed direct donations, items) |
| ✅ | POST | `/offers` | DONOR | `{ shelterId, needRequestId, quantity, condition, description?, photos?: [dataURL ≤ 800 KB, JPEG/PNG/WebP, max 3], dropOff?, pickupArea, pickupAddress, pickupLocation, shareAddressConsent: true, preferredSlots?: [{ from, to }] (max 3) }`. Pickup fields are required unless `dropOff` (only if the requirement allows it). 409 `NGO_NOT_ACCEPTING`, `REQUIREMENT_CLOSED`, `OFFER_EXISTS` (one open offer per requirement); 400 `CONDITION_NOT_ACCEPTED`, `PHOTO_INVALID` (magic bytes checked). Below the minimum or beyond the pickup distance is **flagged**, not blocked. Route has its own 3 MB JSON limit |
| ✅ | GET | `/offers` | DONOR: own · SHELTER: to its shelter · ADMIN: all | `?status=A,B&page=&limit=` |
| ✅ | GET | `/offers/:id` | parties, ADMIN | one offer |
| ✅ | GET | `/offers/:id/photos/:photoId` | parties, ADMIN | image bytes (`Cache-Control: private`) |
| ✅ | POST | `/offers/:id/accept` | SHELTER owner | `{ note? }`. PENDING only (409 `INVALID_OFFER_STATE`). Concurrent accepts never over-reserve (409 `CONCURRENT_MODIFICATION`) |
| ✅ | POST | `/offers/:id/reject` | SHELTER owner | `{ reason }` (required), PENDING only |
| ✅ | POST | `/offers/:id/cancel` | DONOR, SHELTER owner, ADMIN | `{ reason }`. Releases the reservation. An NGO rejects (not cancels) a pending offer. After hand-over (COLLECTED/COMPLETED) a correction is needed instead |

Privacy: the NGO sees the donor's first name only, never phone or email, and only the pickup **area** until it accepts; the exact address and pin are shared after acceptance and only with the donor's consent. The assigned volunteer sees the address only while status is `COLLECTOR_ASSIGNED`.

### Hand-over (G2)
`ACCEPTED → PICKUP_SCHEDULED → COLLECTOR_ASSIGNED → COLLECTED → COMPLETED`. Drop-off offers skip the collector (NGO confirms from `ACCEPTED`/`PICKUP_SCHEDULED`). Window: 3 days from acceptance, extendable **once** by 2 days (from the later of now and the old end). A timer (`OFFER_SWEEP_SECONDS`, default 300) moves offers whose window ended to `ACTION_REQUIRED`; the donor then has 3 days to decide, otherwise `EXPIRED`. The reservation is held while the donor decides and released on cancel/expiry/completion. **Nothing is ever moved to another NGO automatically.**

| | Method | Path | Auth | Body / notes |
|---|---|---|---|---|
| ✅ | POST | `/offers/:id/schedule` | SHELTER owner | `{ from, to }` ≤ 12 h, not in the past, must start before the window ends. `ACCEPTED → PICKUP_SCHEDULED` (later calls just move the slot) |
| ✅ | POST | `/offers/:id/extend` | DONOR, SHELTER owner | `{}`. Once per offer (409 `EXTENSION_USED`) |
| ✅ | GET | `/offers/collectors` | SHELTER | available volunteers `[{ id, name }]` |
| ✅ | POST | `/offers/:id/collector` | SHELTER owner | `{ kind: "VOLUNTEER", volunteerId }` or `{ kind: "STAFF", name, phone? }`. Not for drop-off. Issues a new hand-over code (HMAC of offer id + issue time, never stored) → `COLLECTOR_ASSIGNED` |
| ✅ | POST | `/offers/:id/code` | DONOR | `{}`: new code (after a lock) |
| ✅ | POST | `/offers/:id/collect` | assigned VOLUNTEER, or SHELTER owner (staff collector) | `{ code }` (the donor's 6 digits; only the donor's view has `handoverCode`). Wrong → 400 `OTP_INVALID` with `attemptsLeft`; 5 wrong → 423 `OTP_LOCKED`. → `COLLECTED` |
| ✅ | POST | `/offers/:id/confirm` | SHELTER owner | `{ receivedQty (0…offered), note? }` (note required if fewer). One transaction: releases the reservation, `fulfilledQty += receivedQty`, shelter stock and last delivery, certificate number if > 0 → `COMPLETED` |
| ✅ | POST | `/offers/:id/decision` | DONOR | `{ action: EXTEND \| CANCEL \| GIVE_ELSEWHERE, reason? }`, only in `ACTION_REQUIRED` |
| ✅ | GET / POST | `/offers/:id/messages` | parties (admin read-only) | `{ text }` ≤ 1000. Read-only once rejected/cancelled/expired. NGO and collector see the donor's first name only |
| ✅ | GET | `/public/certificates/:no` | public (rate-limited) | `{ certificateNo, issuedAt, donor (initials), ngo: { name, city, verified }, category, condition, quantity }`. No contact details or address |

### Trust: reviews, problem reports, insights (G3)
| | Method | Path | Auth | Body / notes |
|---|---|---|---|---|
| ✅ | POST | `/offers/:id/review` | DONOR (own) | `{ rating: 1–5, comment? ≤ 500 }`. COMPLETED offers only, within 60 days of completion; one per offer (409 `REVIEW_EXISTS`) |
| ✅ | POST | `/offers/:id/review/reply` | SHELTER owner | `{ text }`, once |
| ✅ | GET | `/offers/reviews` | ADMIN | `?hidden=true\|false&page=&limit=` |
| ✅ | POST | `/offers/reviews/:reviewId/hide` · `/unhide` | ADMIN | hide needs `{ reason }`; hidden reviews leave the NGO's public rating |
| ✅ | POST | `/offers/:id/disputes` | DONOR, SHELTER owner | `{ reason: QUANTITY_MISMATCH\|NOT_COLLECTED\|ITEMS_NOT_AS_DESCRIBED\|MISCONDUCT\|OTHER, description ≥ 10 }`. Not on PENDING/REJECTED offers; one open report per offer (409 `DISPUTE_EXISTS`) |
| ✅ | GET | `/offers/disputes` | DONOR/SHELTER: own · ADMIN: all | `?status=OPEN\|RESOLVED\|DISMISSED` |
| ✅ | POST | `/offers/disputes/:disputeId/resolve` | ADMIN | `{ outcome: RESOLVED\|DISMISSED, note, correctedReceivedQty? }`. A correction on a COMPLETED offer runs in one transaction: offer `receivedQty`, need `fulfilledQty` (may reopen the need), shelter stock (clamped at 0), certificate added/removed |
| ✅ | GET | `/offers/insights` | SHELTER (own) · ADMIN (`?shelterId=`) | `{ offers: { total, byStatus, acceptanceRate, medianHoursToAccept, completed, expired, awaitingDecision }, items: { offered, received, receivedRate }, byCategory, daily (30 days, Asia/Kolkata), rating, disputes: { open, total }, distributions (NGO-reported) }`, all computed from stored records |

### NGO records (G3, shelters module)
| | Method | Path | Auth | Body / notes |
|---|---|---|---|---|
| ✅ | GET / POST | `/shelters/:id/distributions` | GET: ADMIN, SHELTER owner · POST: SHELTER owner | `{ category, quantity, distributedOn (not future, ≤ 90 days ago), beneficiaries?, area?, note? }`. Takes stock off the shelter atomically (409 `INSUFFICIENT_STOCK` with `onHand`). Shown publicly as **NGO-reported** |
| ✅ | GET / POST | `/shelters/:id/documents` | GET: ADMIN, SHELTER owner · POST: SHELTER owner | `{ kind, filename, file: dataURL }`. PDF/JPEG/PNG checked from the bytes (400 `FILE_INVALID`), ≤ 2 MB, max 6 (409 `LIMIT_REACHED`). Route has its own 3 MB JSON limit |
| ✅ | GET / DELETE | `/shelters/:id/documents/:docId` | GET: ADMIN, owner (file bytes) · DELETE: owner (not once accepted) | |
| ✅ | POST | `/shelters/:id/documents/:docId/review` | ADMIN | `{ status: ACCEPTED\|REJECTED, note? }` (note required to reject) |

## Notifications (M4)
| | Method | Path | Auth |
|---|---|---|---|
| ✅ | GET | `/notifications` | any (own), `?unread=&page=&limit=` |
| ✅ | GET | `/notifications/unread-count` | any → `{ count }` |
| ✅ | PATCH | `/notifications/:id/read` | owner |
| ✅ | PATCH | `/notifications/read-all` | any |

## Analytics (M2)
Every number is computed from the database at request time (no stored or hardcoded figures). Days are grouped in `ANALYTICS_TZ` (default `Asia/Kolkata`).

| | Method | Path | Auth | Response |
|---|---|---|---|---|
| ✅ | GET | `/analytics/overview` | ADMIN | `{ donations: { PENDING, VERIFIED, REJECTED }, donors, stock: { available, reserved, distributed }, shelters: { verified, pending }, needs: { active, unitsOutstanding, sheltersWithNeeds }, bundles: { RESERVED, ASSIGNED, PICKED_UP, CONFIRMED, CANCELLED, onTheWay }, delivered: { items, deliveries, shelters }, volunteers: { volunteers, availableVolunteers }, generatedAt }` |
| ✅ | GET | `/analytics/category-stock` | ADMIN | `[{ category, available, reserved, distributed }]` |
| ✅ | GET | `/analytics/shelter-demand` | ADMIN | shelters with an active need, most still-needed first: `[{ shelterId, name, verified, needed, fulfilled, onTheWay, stillNeeded }]` |
| ✅ | GET | `/analytics/distribution-trend` | ADMIN | `?days=7..90` (default 30) → `[{ date: "YYYY-MM-DD", quantity, deliveries }]`, confirmed deliveries per day, zero-filled |
| ✅ | GET | `/public/impact` | public, `Cache-Control: public, max-age=30` | aggregates only, no names: `{ itemsDistributed, deliveriesConfirmed, sheltersServed, donors, byCategory: { [category]: quantity }, trend: [{ date, quantity }] (30 days), generatedAt }` |
