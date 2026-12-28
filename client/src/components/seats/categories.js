export const categories = {
  standard: { label: 'Standard', seat: 'border-haze' },
  premium: { label: 'Premium', seat: 'border-marquee' },
  recliner: { label: 'Recliner', seat: 'border-exit' },
};

// For lists of booked seats, on a ticket or for staff at the door.
export const seatName = ({ label, wheelchair }) => (wheelchair ? `${label} (wheelchair space)` : label);
export const seatLabel = (seat) => `${seat.row}${seat.number}`;
