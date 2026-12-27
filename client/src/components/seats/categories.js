export const categories = {
  standard: { label: 'Standard', seat: 'border-haze' },
  premium: { label: 'Premium', seat: 'border-marquee' },
  recliner: { label: 'Recliner', seat: 'border-exit' },
};

export const seatLabel = (seat) => `${seat.row}${seat.number}`;
