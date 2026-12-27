import { useState } from 'react';
import { Link, NavLink } from 'react-router';
import { navigation } from './navigation.js';

const linkClass = ({ isActive }) =>
  `flex min-h-11 items-center rounded-md px-3 font-medium hover:text-screen ${isActive ? 'text-screen underline decoration-curtain decoration-3 underline-offset-8' : 'text-haze'}`;

export default function Header() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-40 bg-ink">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-6 px-4 py-2 sm:px-6">
        <Link to="/" onClick={close} className="flex min-h-11 items-center font-display text-3xl font-extrabold">
          Movie Ticket Booking
        </Link>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-controls="main-navigation"
          className="min-h-11 rounded-md px-3 font-medium md:hidden"
        >
          {open ? 'Close' : 'Menu'}
        </button>
        <nav id="main-navigation" aria-label="Main" className={`${open ? 'block' : 'hidden'} w-full pb-2 md:block md:w-auto md:pb-0`}>
          <ul className="flex flex-col md:flex-row md:gap-2">
            {navigation.map(({ to, label }) => (
              <li key={to}>
                <NavLink to={to} end={to === '/'} onClick={close} className={linkClass}>
                  {label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </header>
  );
}
