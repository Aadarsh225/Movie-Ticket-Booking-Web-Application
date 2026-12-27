import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

// Stands in for a payment provider: no money moves. It signs its answers as real providers do, so the rest of
// the application must verify payments properly. A real provider replaces this file and routes/demo-gateway.js.
// With a webhookUrl it also reports each result there a moment later, in case the browser never does.
export function createDemoGateway(secret, { webhookUrl } = {}) {
  // A separate key made from an existing secret, so there is nothing more to configure.
  const key = createHmac('sha256', secret).update('demo payment gateway').digest();
  const sign = (text) => createHmac('sha256', key).update(text).digest('hex');

  function matches(text, signature) {
    const expected = Buffer.from(sign(text));
    const given = Buffer.from(String(signature));
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  return {
    async createOrder() {
      return { id: `order_${randomUUID()}` };
    },

    isPaymentGenuine: ({ orderId, paymentId, signature }) => matches(`payment|${orderId}|${paymentId}`, signature),

    isEventGenuine: (body, signature) => matches(`event|${body}`, signature),

    signEvent(event) {
      const body = JSON.stringify(event);
      return { body, signature: sign(`event|${body}`) };
    },

    announce(event) {
      if (!webhookUrl) return;
      const { body, signature } = this.signEvent(event);
      const headers = { 'Content-Type': 'application/json', 'X-Payment-Signature': signature };
      // shortcut: one attempt only; a real provider repeats until it gets an answer.
      setTimeout(async () => {
        try {
          const response = await fetch(webhookUrl, { method: 'POST', headers, body, signal: AbortSignal.timeout(10_000) });
          if (!response.ok) console.error('Payment webhook answered', response.status);
        } catch (error) {
          console.error('Payment webhook failed:', error.message);
        }
      }, 3000).unref();
    },

    // What the provider does when the customer approves. Paying an order again gives the same payment.
    approve(orderId) {
      const paymentId = `pay_${sign(`id|${orderId}`).slice(0, 24)}`;
      return { orderId, paymentId, signature: sign(`payment|${orderId}|${paymentId}`) };
    },

    // Refunding a payment again gives the same refund, so a retry after a crash never pays twice.
    async refund({ paymentId }) {
      return { id: `refund_${sign(`refund|${paymentId}`).slice(0, 24)}` };
    },
  };
}
