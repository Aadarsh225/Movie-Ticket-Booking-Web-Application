import { Link } from 'react-router';
import Button from '../ui/Button.jsx';
import { navigation } from './navigation.js';

function goToTop() {
  window.scrollTo(0, 0);
  // Otherwise the next Tab key would jump down here again.
  document.getElementById('main').focus({ preventScroll: true });
}

export default function Footer() {
  return (
    <footer className="print:hidden mt-20 bg-midnight text-haze">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="font-display text-2xl font-bold text-screen">Movie Ticket Booking</p>
          <p className="mt-1">Cinema tickets, booked seat by seat.</p>
          {/* The terms of TMDB require this notice. */}
          <p className="mt-4 max-w-md text-sm">
            Some movie details come from{' '}
            <a href="https://www.themoviedb.org" className="underline underline-offset-4 hover:text-screen">
              TMDB
            </a>
            . This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 md:items-end">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-6">
              {[...navigation, { to: '/help', label: 'Help' }].map(({ to, label }) => (
                <li key={to}>
                  <Link to={to} className="flex min-h-11 items-center hover:text-screen">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          <Button variant="quiet" className="-ml-5 md:-mr-5 md:ml-0" onClick={goToTop}>
            Back to top
          </Button>
        </div>
      </div>
    </footer>
  );
}
