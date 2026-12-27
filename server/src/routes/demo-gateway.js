import { Router } from 'express';
import { z } from 'zod';
import { limitPerUser } from '../middleware/limits.js';
import { validate } from '../middleware/validate.js';
import { ownBookingId, recordDecline } from '../services/payments.js';

const payBody = z.strictObject({ orderId: z.string().max(100), approve: z.boolean() });

// Plays the part of the payment provider's own page. A real provider replaces this route.
export function demoGatewayRouter({ db, gateway }) {
  const router = Router();

  router.post('/pay', limitPerUser(20, 'Too many payment attempts. Wait a minute and try again.'), validate({ body: payBody }), async (req, res) => {
    const { orderId, approve } = req.valid.body;
    await ownBookingId(db, req.user, orderId);
    if (!approve) {
      // Recorded at once, so that trying again starts a new order.
      await recordDecline(db, orderId);
      gateway.announce({ type: 'payment.declined', orderId });
      return res.json({ approved: false });
    }
    // Approval alone changes nothing here: the booking is confirmed only after the signature is verified.
    const approval = gateway.approve(orderId);
    gateway.announce({ type: 'payment.approved', orderId, paymentId: approval.paymentId });
    return res.json({ approved: true, ...approval });
  });

  return router;
}
