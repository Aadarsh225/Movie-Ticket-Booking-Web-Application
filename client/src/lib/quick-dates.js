import { indianDate } from './format.js';

const DAY = 24 * 60 * 60 * 1000;

// `today` is an Indian date such as 2026-12-29.
export function quickDates(today) {
  const back = (date, days) => indianDate(new Date(date).getTime() - days * DAY);
  const monthStart = (date) => `${date.slice(0, 8)}01`;
  const lastMonthEnd = back(monthStart(today), 1);
  return [
    ['Last 7 days', back(today, 6), today],
    ['Last 30 days', back(today, 29), today],
    ['This month', monthStart(today), today],
    ['Last month', monthStart(lastMonthEnd), lastMonthEnd],
  ];
}
