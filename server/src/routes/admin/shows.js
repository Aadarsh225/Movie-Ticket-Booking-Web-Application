import { Router } from 'express';
import { z } from 'zod';
import { showFormat } from '../../db/schema.js';
import { validate } from '../../middleware/validate.js';
import { cancelDay, cancelShow, changePrices, createShow, exportShows, getDayPlan, getDoorList, getShow, listBusyShows, listQuietShows, listShows, MAX_PRICE, MIN_PRICE, removeShow, repeatShows, updateShow } from '../../services/admin/shows.js';
import { idParams } from '../movies.js';
import { languageCode, optionalText, pageQuery, patchOf } from './schemas.js';

const price = z.number().int().min(MIN_PRICE).max(MAX_PRICE);
const startsAt = z.iso.datetime({ offset: true }).transform((text) => new Date(text));
const prices = z.strictObject({ standard: price, premium: price, recliner: price });

const format = z.enum(showFormat.enumValues);
const subtitles = languageCode.nullable();
const note = optionalText(100);

// Without a language the show has the film's own.
const createBody = z.strictObject({ movieId: z.uuid(), screenId: z.uuid(), startsAt, format: format.default('2D'), language: languageCode.optional(), subtitles: subtitles.default(null), note: note.optional(), prices });
const updateBody = patchOf(z.strictObject({ startsAt, format, language: languageCode, subtitles, note, prices }));
// `days` is how many to fill. With `week` the seven days from `date` on are copied together.
const repeatBody = z
  .strictObject({ date: z.iso.date(), days: z.number().int().min(1).max(28), week: z.boolean().default(false), cinemaId: z.uuid().optional() })
  .refine(({ days, week }) => (week ? days % 7 === 0 : days <= 14), { path: ['days'], message: 'Fill up to 14 days with one day, or whole weeks with a week' });
// ISO dates compare correctly as text.
const pricesBody = z
  .strictObject({ from: z.iso.date(), to: z.iso.date(), cinemaId: z.uuid().optional(), movieId: z.uuid().optional(), percent: z.number().int().min(-50).max(100) })
  .refine(({ percent }) => percent !== 0, { path: ['percent'], message: 'Choose a change above or below 0' })
  .refine(({ from, to }) => from <= to, { path: ['to'], message: 'The last day cannot be before the first day' });
const filters = { date: z.iso.date().optional(), movieId: z.uuid().optional(), cinemaId: z.uuid().optional(), format: z.enum(showFormat.enumValues).optional() };

export function adminShowsRouter({ db, gateway, emails }) {
  const router = Router();

  router.get('/', validate({ query: z.strictObject({ ...filters, ...pageQuery }) }), async (req, res) => {
    res.json(await listShows(db, req.valid.query));
  });

  router.get('/export', validate({ query: z.strictObject(filters) }), async (req, res) => {
    res.type('text/csv').send(await exportShows(db, req.valid.query));
  });

  router.post('/', validate({ body: createBody }), async (req, res) => {
    const show = await createShow(db, req.valid.body);
    emails.sendSoon();
    res.status(201).json(show);
  });

  router.post('/repeat', validate({ body: repeatBody }), async (req, res) => {
    const result = await repeatShows(db, req.valid.body);
    emails.sendSoon();
    res.status(201).json(result);
  });

  router.post('/prices', validate({ body: pricesBody }), async (req, res) => {
    res.json(await changePrices(db, req.valid.body));
  });

  router.post('/cancel-day', validate({ body: z.strictObject({ date: z.iso.date(), cinemaId: z.uuid() }) }), async (req, res) => {
    const result = await cancelDay(db, gateway, req.valid.body);
    emails.sendSoon();
    res.json(result);
  });

  router.get('/day', validate({ query: z.strictObject({ date: z.iso.date() }) }), async (req, res) => {
    res.json(await getDayPlan(db, req.valid.query.date));
  });

  router.get('/busy', async (req, res) => {
    res.json({ items: await listBusyShows(db) });
  });

  router.get('/quiet', async (req, res) => {
    res.json({ items: await listQuietShows(db) });
  });

  router.get('/:id', validate({ params: idParams }), async (req, res) => {
    res.json(await getShow(db, req.valid.params.id));
  });

  router.get('/:id/door', validate({ params: idParams }), async (req, res) => {
    res.json(await getDoorList(db, req.valid.params.id));
  });

  router.patch('/:id', validate({ params: idParams, body: updateBody }), async (req, res) => {
    res.json(await updateShow(db, req.valid.params.id, req.valid.body));
  });

  router.post('/:id/cancel', validate({ params: idParams }), async (req, res) => {
    const show = await cancelShow(db, gateway, req.valid.params.id);
    emails.sendSoon();
    res.json(show);
  });

  router.delete('/:id', validate({ params: idParams }), async (req, res) => {
    await removeShow(db, req.valid.params.id);
    res.json({ result: 'deleted' });
  });

  return router;
}
