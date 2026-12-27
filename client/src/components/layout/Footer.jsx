import { Link } from 'react-router';
import { navigation } from './navigation.js';

export default function Footer() {
  return (
    <footer className="print:hidden mt-20 bg-midnight text-haze">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="font-display text-2xl font-bold text-screen">Movie Ticket Booking</p>
          <p className="mt-1">Cinema tickets, booked seat by seat.</p>
        </div>
        <nav aria-label="Footer">
          <ul className="flex flex-wrap gap-x-6">
            {navigation.map(({ to, label }) => (
              <li key={to}>
                <Link to={to} className="flex min-h-11 items-center hover:text-screen">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </footer>
  );
}
