import request from 'supertest';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { payments, seatHolds } from '../src/db/schema.js';
import { createDemoGateway } from '../src/payments/demo-gateway.js';
import { factories } from './factories.js';
import { as, demoGateway, testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
afterAll(() => pool.end());

let approved, declined;
beforeEach(async () => {
  await reset();
  const screen = await make.screen(await make.cinema());
  const [seat] = await make.seats(screen, [{ row: 'A', number: 1 }]);
  const show = await make.show(await make.movie(), screen);
  const { body: booking } = await request(app).post('/api/bookings').set(as('asha')).send({ showId: show.id, seatIds: [seat.id] });
  const { orderId } = (await request(app).post(`/api/bookings/${booking.id}/payment`).set(as('asha'))).body;
  approved = { type: 'payment.approved', orderId, paymentId: demoGateway.approve(orderId).paymentId };
  declined = { type: 'payment.declined', orderId };
});

function send(event, change = {}) {
  const { body, signature } = { ...demoGateway.signEvent(event), ...change };
  return request(app).post('/api/webhooks/payments').set('Content-Type', 'application/json').set('X-Payment-Signature', signature).send(body);
}
const state = async () => {
  const [booking] = await db.query.bookings.findMany();
  const [payment] = await db.select().from(payments);
  return [booking.status, payment.status];
};

test('an approved payment confirms the booking without the browser', async () => {
  await send(approved).expect(200);
  expect(await state()).toEqual(['confirmed', 'paid']);
});

test('missing, wrong and reused signatures are refused', async () => {
  const { body, signature } = demoGateway.signEvent(approved);
  await send(approved, { signature: '' }).expect(401);
  await send(approved, { signature: '0'.repeat(64) }).expect(401);
  // One changed byte, even a space, is a different message.
  await send(approved, { body: `${body} ` }).expect(401);
  await send(declined, { signature }).expect(401);
  await request(app).post('/api/webhooks/payments').send(approved).expect(401);
  await request(app).post('/api/webhooks/payments').set('Content-Type', 'text/plain').set('X-Payment-Signature', signature).send(body).expect(401);
  // The signature shown to the browser is not valid for events.
  await send(approved, { signature: demoGateway.approve(approved.orderId).signature }).expect(401);
  expect(await state()).toEqual(['pending', 'pending']);
});

test('duplicate events and events in the wrong order do no harm', async () => {
  await Promise.all([send(approved), send(approved), send(approved)]);
  await send(declined).expect(200);
  expect(await state()).toEqual(['confirmed', 'paid']);
  expect(await db.select().from(seatHolds)).toHaveLength(1);
});

test('an approval after a decline of the same order still counts', async () => {
  await send(declined).expect(200);
  expect(await state()).toEqual(['pending', 'failed']);
  await send(approved).expect(200);
  expect(await state()).toEqual(['confirmed', 'paid']);
});

test('unknown event types are accepted and change nothing', async () => {
  await send({ type: 'payment.disputed', orderId: approved.orderId }).expect(200);
  expect(await state()).toEqual(['pending', 'pending']);
});

test('the gateway reports a result by itself a moment later', async () => {
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  try {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    createDemoGateway('test', { webhookUrl: `http://127.0.0.1:${server.address().port}/api/webhooks/payments` }).announce(approved);
    vi.advanceTimersByTime(3000);
    vi.useRealTimers();
    await vi.waitFor(async () => expect(await state()).toEqual(['confirmed', 'paid']), { timeout: 12_000 });
  } finally {
    vi.useRealTimers();
    server.close();
  }
}, 15_000);
