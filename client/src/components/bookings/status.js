export const statuses = {
  pending: { label: 'Waiting for payment', color: 'text-marquee' },
  confirmed: { label: 'Confirmed', color: 'text-exit' },
  cancelled: { label: 'Cancelled', color: 'text-haze' },
  expired: { label: 'Expired', color: 'text-haze' },
};

// How long before the show a paid booking can still be cancelled. The same as on the server, which decides.
export const CANCEL_UNTIL_MS = 2 * 60 * 60 * 1000;
// How long before the show staff can check tickets in. The same as on the server, which decides.
export const CHECK_IN_FROM_MS = 4 * 60 * 60 * 1000;
