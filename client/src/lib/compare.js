const percent = new Intl.NumberFormat('en-IN', { style: 'percent' });

// `when` is the time that `before` is about, such as: in the 7 days before.
export function describeChange(now, before, when) {
  if (!before) return `${now ? 'Nothing' : 'Also nothing'} ${when}`;
  if (now === before) return `The same as ${when}`;
  return `${percent.format(Math.abs(now - before) / before)} ${now > before ? 'more' : 'less'} than ${when}`;
}
