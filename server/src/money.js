const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', trailingZeroDisplay: 'stripIfInteger' });

export const formatPrice = (paise) => rupees.format(paise / 100);
