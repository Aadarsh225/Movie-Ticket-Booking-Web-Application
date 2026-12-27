import express, { Router } from 'express';
import { HttpError } from '../errors.js';
import { recordDecline, settlePayment } from '../services/payments.js';

// The gateway reports results here, so a payment counts even if the customer closes the page.
// Events may arrive twice or in any order; both handlers allow for that.
export function paymentWebhook({ db, gateway, emails }) {
  const router = Router();

  router.post('/', express.raw({ type: 'application/json', limit: '100kb' }), async (req, res) => {
    const body = Buffer.isBuffer(req.body) ? req.body.toString() : '';
    if (!gateway.isEventGenuine(body, req.get('X-Payment-Signature'))) throw new HttpError(401, 'INVALID_SIGNATURE', 'The signature is not valid.');
    const { type, orderId, paymentId } = JSON.parse(body);
    if (type === 'payment.approved') {
      await settlePayment(db, gateway, { orderId, paymentId });
      emails.sendSoon();
    }
    if (type === 'payment.declined') await recordDecline(db, orderId);
    // Other events are accepted and ignored, so the gateway does not keep repeating them.
    res.json({ received: true });
  });

  return router;
}
