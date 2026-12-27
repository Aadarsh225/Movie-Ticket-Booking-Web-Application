import { and, eq, gt, isNull, lt, lte, sql } from 'drizzle-orm';
import { bookings } from '../db/schema.js';
import { confirmationEmail, reminderEmail } from '../email/templates.js';

const HOUR = 60 * 60_000;
const BATCH = 50;

// What is sent for a confirmed booking. `sentAt` is the column that remembers it.
const kinds = [
  // After a day the customer has long seen the ticket on the site, so an old failure is dropped.
  { sentAt: 'confirmationSentAt', write: confirmationEmail, due: (now) => gt(bookings.confirmedAt, new Date(now - 24 * HOUR)) },
  {
    sentAt: 'reminderSentAt',
    write: reminderEmail,
    // Someone who booked within these 3 hours has only just had the confirmation.
    due: (now) => and(lte(bookings.startsAt, new Date(now + 3 * HOUR)), lt(bookings.confirmedAt, sql`${bookings.startsAt} - interval '3 hours'`), isNull(bookings.checkedInAt)),
  },
];

// Emails are looked up from the bookings instead of being sent by the payment, so a mail failure can never affect a booking.
export function createEmails({ db, mailer, siteUrl }) {
  async function sendOne({ sentAt, write }, id, due) {
    // Marking first means two runs at the same moment cannot both send it.
    // shortcut: an email is lost if the server stops during this second; use a mail queue if that ever matters.
    const [claimed] = await db
      .update(bookings)
      .set({ [sentAt]: new Date() })
      .where(and(eq(bookings.id, id), due))
      .returning({ id: bookings.id });
    if (!claimed) return true;
    try {
      const booking = await db.query.bookings.findFirst({ where: eq(bookings.id, id), with: { user: { columns: { name: true, email: true } }, seats: { columns: { label: true } } } });
      await mailer.send({ to: booking.user.email, ...write(booking, `${siteUrl}/bookings/${id}`) });
      return true;
    } catch (error) {
      console.error(`Email for booking ${id} failed:`, error.message);
      // An address that the mail server rejects for good is not tried again.
      if (error.code === 'EENVELOPE' && error.responseCode >= 500) return true;
      await db.update(bookings).set({ [sentAt]: null }).where(eq(bookings.id, id));
      return false;
    }
  }

  // Sends everything that is due and returns how many emails have to be tried again.
  async function sendDue() {
    if (!mailer) return 0;
    let failed = 0;
    for (const kind of kinds) {
      const now = Date.now();
      const due = and(eq(bookings.status, 'confirmed'), isNull(bookings[kind.sentAt]), gt(bookings.startsAt, new Date(now)), kind.due(now));
      const found = await db.select({ id: bookings.id }).from(bookings).where(due).limit(BATCH);
      for (const { id } of found) if (!(await sendOne(kind, id, due))) failed += 1;
    }
    return failed;
  }

  return {
    sendDue,
    // For requests: answers at once and never fails. The background job repeats what did not work.
    sendSoon() {
      sendDue().catch((error) => console.error('Sending emails failed:', error.message));
    },
  };
}
