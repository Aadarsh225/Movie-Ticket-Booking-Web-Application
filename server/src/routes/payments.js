import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../middleware/validate.js';
import { verifyPayment } from '../services/payments.js';

const verifyBody = z.strictObject({ orderId: z.string().max(100), paymentId: z.string().max(100), signature: z.string().max(200) });

export function paymentsRouter({ db, gateway, emails }) {
  const router = Router();

  router.post('/verify', validate({ body: verifyBody }), async (req, res) => {
    const booking = await verifyPayment(db, gateway, req.user, req.valid.body);
    emails.sendSoon();
    res.json(booking);
  });

  return router;
}
