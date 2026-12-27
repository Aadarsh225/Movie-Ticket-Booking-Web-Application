import express from 'express';
import request from 'supertest';
import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { HttpError } from '../src/errors.js';
import { errorHandler, notFound } from '../src/middleware/errors.js';
import { validate } from '../src/middleware/validate.js';

const app = express();
app.use(express.json({ limit: '1kb' }));
app.post(
  '/items/:id',
  validate({ params: z.object({ id: z.coerce.number().int() }), query: z.object({ page: z.coerce.number().default(1) }), body: z.strictObject({ name: z.string().min(1) }) }),
  (req, res) => res.json(req.valid),
);
app.get('/taken', async () => {
  throw new HttpError(409, 'SEAT_TAKEN', 'That seat was just taken.');
});
app.get('/crash', async () => {
  throw new Error('password=hunter2');
});
app.use(notFound);
app.use(errorHandler);

test('valid input is parsed and converted', async () => {
  const { body } = await request(app).post('/items/7').send({ name: 'A' }).expect(200);
  expect(body).toEqual({ params: { id: 7 }, query: { page: 1 }, body: { name: 'A' } });
});

test('all invalid fields are reported and unknown fields are rejected', async () => {
  const { body } = await request(app).post('/items/x').send({ name: '', role: 'admin' }).expect(400);
  expect(body.error.code).toBe('VALIDATION_FAILED');
  expect(body.error.details.map((detail) => detail.field)).toEqual(['id', 'name', 'body']);
});

test('a missing body is a validation error, not a crash', async () => {
  const { body } = await request(app).post('/items/1').expect(400);
  expect(body.error.code).toBe('VALIDATION_FAILED');
});

test.each([
  ['malformed JSON', () => request(app).post('/items/1').type('json').send('{oops'), 400, 'INVALID_JSON'],
  ['an oversized body', () => request(app).post('/items/1').send({ name: 'x'.repeat(2000) }), 413, 'TOO_LARGE'],
  ['an unknown address', () => request(app).get('/none'), 404, 'NOT_FOUND'],
  ['a malformed address', () => request(app).post('/items/%E0%A4%A'), 400, 'BAD_REQUEST'],
  ['a known error', () => request(app).get('/taken'), 409, 'SEAT_TAKEN'],
])('%s has a consistent response', async (name, send, status, code) => {
  const { body } = await send().expect(status);
  expect(body.error).toMatchObject({ code, message: expect.any(String) });
});

test('unexpected errors are logged but not exposed', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const response = await request(app).get('/crash').expect(500);
  expect(response.text).not.toContain('hunter2');
  expect(log).toHaveBeenCalledOnce();
  log.mockRestore();
});
