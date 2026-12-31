import request from 'supertest';
import { afterAll, beforeEach, expect, test } from 'vitest';
import { seatHolds } from '../src/db/schema.js';
import { factories, inHours } from './factories.js';
import { testApp } from './test-app.js';
import { connectTestDb } from './test-db.js';

const { pool, db, reset } = connectTestDb();
const make = factories(db);
const app = testApp({ db });
beforeEach(reset);
afterAll(() => pool.end());

test('open cinemas are listed by city and name', async () => {
  await make.cinema({ name: 'Palace', city: 'Puri' });
  await make.cinema({ name: 'Regal', city: 'Cuttack' });
  await make.cinema({ name: 'Galaxy', city: 'Cuttack' });
  await make.cinema({ name: 'Shut', isActive: false });
  const { body } = await request(app).get('/api/cinemas').expect(200);
  expect(body.items.map((cinema) => cinema.name)).toEqual(['Galaxy', 'Regal', 'Palace']);
  expect(Object.keys(body.items[0]).sort()).toEqual(['address', 'city', 'facilities', 'films', 'formats', 'id', 'lowestPrice', 'name', 'nextShowAt', 'notice', 'phone']);
});

test('a cinema has its own bookable shows only, soonest first', async () => {
  const movie = await make.movie();
  const cinema = await make.cinema();
  const screen = await make.screen(cinema);
  const later = await make.show(movie, screen, inHours(10));
  const sooner = await make.show(movie, screen, inHours(5));
  await make.show(movie, screen, inHours(-1));
  await make.show(await make.movie({ isActive: false }), screen, inHours(20));
  await make.show(movie, await make.screen(cinema, { name: 'Closed', isActive: false }));
  await make.show(movie, await make.screen(await make.cinema({ name: 'Other' })));
  const { body } = await request(app).get(`/api/cinemas/${cinema.id}`).expect(200);
  expect(body).toMatchObject({ id: cinema.id, name: 'Regal', city: 'Bhubaneswar', address: '1 Main Road' });
  expect(body.shows.map((show) => show.id)).toEqual([sooner.id, later.id]);
  expect(body.shows[0]).toMatchObject({ movie: { id: movie.id, title: 'Night Train' }, screen: { name: 'Screen 1' }, prices: { standard: 20000 } });
});

test('closed and unknown cinemas are not found', async () => {
  const closed = await make.cinema({ isActive: false });
  await request(app).get(`/api/cinemas/${closed.id}`).expect(404);
  await request(app).get('/api/cinemas/6a8c1f0e-1111-4111-8111-111111111111').expect(404);
  await request(app).get('/api/cinemas/regal').expect(400);
});

test('each cinema says how many different films can be booked there and when the next show starts', async () => {
  const [train, moons] = [await make.movie(), await make.movie({ title: 'Paper Moons' })];
  const regal = await make.cinema();
  const screen = await make.screen(regal);
  const second = await make.screen(regal, { name: 'Screen 2' });
  const next = await make.show(train, screen, inHours(4));
  await make.show(train, second, inHours(5));
  await make.show(moons, screen, inHours(10));
  await make.show(await make.movie({ title: 'Begun' }), screen, inHours(-1));
  await make.show(await make.movie({ title: 'Called off' }), screen, inHours(20), { cancelledAt: new Date() });
  await make.cinema({ name: 'Quiet' });
  const { body } = await request(app).get('/api/cinemas').expect(200);
  expect(body.items.map(({ name, films, nextShowAt }) => [name, films, nextShowAt])).toEqual([['Quiet', 0, null], ['Regal', 2, next.startsAt.toISOString()]]);
});

test('each cinema says in which formats it shows films that can still be booked', async () => {
  const film = await make.movie();
  const screen = await make.screen(await make.cinema());
  for (const [index, format] of ['IMAX 3D', '2D', 'IMAX 3D'].entries()) await make.show(film, screen, inHours(5 * (index + 1)), { format });
  await make.show(film, screen, inHours(-5), { format: '3D' });
  await make.show(film, screen, inHours(30), { format: 'IMAX 2D', cancelledAt: new Date() });
  await make.cinema({ name: 'Quiet' });
  const { body } = await request(app).get('/api/cinemas').expect(200);
  expect(body.items.map(({ name, formats }) => [name, formats])).toEqual([['Quiet', []], ['Regal', ['2D', 'IMAX 3D']]]);
});

test('each cinema says from what price there are free seats', async () => {
  const film = await make.movie();
  const user = await make.user();
  const hall = async (cinema, name) => {
    const screen = await make.screen(cinema, { name });
    return [screen, (await make.seats(screen, [{ row: 'A', number: 1 }]))[0]];
  };
  const regal = await make.cinema();
  const [[screen], [small, seat]] = [await hall(regal, 'Screen 1'), await hall(regal, 'Screen 2')];
  await make.show(film, screen, inHours(5), { standardPrice: 25000, premiumPrice: 18000, reclinerPrice: 40000 });
  await make.show(film, screen, inHours(10), { standardPrice: 5000, cancelledAt: new Date() });
  const full = await make.show(film, small, inHours(5), { standardPrice: 9000 });
  const lowest = async () => (await request(app).get('/api/cinemas').expect(200)).body.items.map((cinema) => cinema.lowestPrice);
  expect(await lowest()).toEqual([9000]);
  await db.insert(seatHolds).values({ showId: full.id, seatId: seat.id, bookingId: (await make.booking(user, full)).id, heldUntil: null });
  expect(await lowest()).toEqual([18000]);
});
test('a cinema names its open screens with the seats that work', async () => {
  const cinema = await make.cinema();
  const [second, first, closed] = [await make.screen(cinema, { name: 'Screen 2' }), await make.screen(cinema), await make.screen(cinema, { name: 'Closed', isActive: false })];
  await make.screen(cinema, { name: 'Being built' });
  await make.seats(first, [{ row: 'A', number: 1 }, { row: 'A', number: 2, wheelchair: true }, { row: 'A', number: 3, outOfOrder: true }]);
  await make.seats(second, [{ row: 'A', number: 1 }]);
  await make.seats(closed, [{ row: 'A', number: 1 }]);
  await make.seats(await make.screen(await make.cinema({ name: 'Other' })), [{ row: 'A', number: 1 }]);
  const { body } = await request(app).get(`/api/cinemas/${cinema.id}`).expect(200);
  expect(body.screens).toEqual([
    { id: first.id, name: 'Screen 1', seats: 2, wheelchairSpaces: 1 },
    { id: second.id, name: 'Screen 2', seats: 1, wheelchairSpaces: 0 },
  ]);
});
