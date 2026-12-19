'use strict';
// NGO_VERIFICATION_REQUIRED=false (the current default): donors can find and
// offer to NGOs an admin has not verified yet. They are never shown as verified,
// and an NGO an admin declined stays hidden.
process.env.NGO_VERIFICATION_REQUIRED = 'false';
const request = require('supertest');
const app = require('../src/app');
const { startDB, clearDB, stopDB } = require('./helpers/db');
const { createUser, bearer } = require('./helpers/factory');

beforeAll(startDB);
afterEach(clearDB);
afterAll(stopDB);

const HOME = { lat: 28.62, lng: 77.21 };

async function ngo(name) {
  const u = await createUser('SHELTER');
  const s = await request(app)
    .post('/api/shelters')
    .set(bearer(u.token))
    .send({ name, address: `${name} road`, location: { lat: 28.6675, lng: 77.2303 }, peopleServed: 80, city: 'Delhi' })
    .expect(201);
  const n = await request(app)
    .post('/api/needs')
    .set(bearer(u.token))
    .send({ category: 'JACKET', quantityNeeded: 50, urgency: 'HIGH', acceptedConditions: ['NEW', 'GOOD'] })
    .expect(201);
  return { user: u, shelterId: s.body.data._id, needId: n.body.data._id };
}

const offer = (donor, n) =>
  request(app)
    .post('/api/offers')
    .set(bearer(donor.token))
    .send({ shelterId: n.shelterId, needRequestId: n.needId, quantity: 10, condition: 'GOOD', pickupArea: 'Connaught Place', pickupAddress: 'Flat 4, CP', pickupLocation: HOME, shareAddressConsent: true });

describe('Discovery without admin verification', () => {
  test('unverified NGO is listed (marked unverified), takes offers; declined NGO stays hidden', async () => {
    const admin = await createUser('ADMIN');
    const donor = await createUser('DONOR');
    const fresh = await ngo('Fresh NGO');
    const declined = await ngo('Declined NGO');
    await request(app).post(`/api/shelters/${declined.shelterId}/reject`).set(bearer(admin.token)).send({ reason: 'Registration number does not match' }).expect(200);

    const list = (await request(app).get('/api/discover/ngos').set(bearer(donor.token)).expect(200)).body.data;
    expect(list.map((x) => x.name)).toEqual(['Fresh NGO']);
    expect(list[0]).toMatchObject({ verified: false, verificationScope: null, openRequirements: 1 });

    const profile = (await request(app).get(`/api/discover/ngos/${fresh.shelterId}`).set(bearer(donor.token)).expect(200)).body.data;
    expect(profile.verified).toBe(false);
    await request(app).get(`/api/discover/ngos/${declined.shelterId}`).set(bearer(donor.token)).expect(404);

    // The NGO itself accepts: no admin step anywhere in the offer flow.
    const o = await offer(donor, fresh).expect(201);
    await request(app).post(`/api/offers/${o.body.data._id}/accept`).set(bearer(fresh.user.token)).send({}).expect(200);
    await offer(donor, declined).expect(404);

    // Verifying later just adds the badge.
    await request(app).post(`/api/shelters/${fresh.shelterId}/verify`).set(bearer(admin.token)).expect(200);
    const after = (await request(app).get(`/api/discover/ngos/${fresh.shelterId}`).set(bearer(donor.token)).expect(200)).body.data;
    expect(after.verified).toBe(true);
    expect(after.verificationScope).toMatch(/not an audit/);
  });
});
