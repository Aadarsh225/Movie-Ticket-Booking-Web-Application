import { useState } from 'react';
import { Link, NavLink } from 'react-router';
import { useUser } from '../../context/user-context.js';
import AccountMenu from '../auth/AccountMenu.jsx';
import Offline from './Offline.jsx';
import { accountNavigation, adminNavigation, navigation } from './navigation.js';

const linkClass = ({ isActive }) =>
  `flex min-h-11 items-center rounded-md px-3 font-medium hover:text-screen ${isActive ? 'text-screen underline decoration-curtain decoration-3 underline-offset-8' : 'text-haze'}`;

export default function Header() {
  const [open, setOpen] = useState(false);
  const { user } = useUser();
  const close = () => setOpen(false);
  const links = [...navigation, ...(user ? accountNavigation : []), ...(user?.role === 'admin' ? adminNavigation : [])];

  return (
    <header className="print:hidden sticky top-0 z-40 bg-ink">
      <Offline />
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-3 lg:gap-x-6 px-4 py-2 sm:px-6">
        <Link to="/" onClick={close} className="flex min-h-11 min-w-0 flex-1 items-center font-display text-2xl leading-none font-extrabold sm:text-3xl lg:flex-none">
          Movie Ticket Booking
        </Link>
        <div className="flex items-center gap-2 lg:order-last">
          <AccountMenu />
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-controls="main-navigation"
            className="min-h-11 rounded-md px-3 font-medium lg:hidden"
          >
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
        <nav id="main-navigation" aria-label="Main" className={`${open ? 'block' : 'hidden'} w-full pb-2 lg:ml-auto lg:block lg:w-auto lg:pb-0`}>
          <ul className="flex flex-col lg:flex-row lg:gap-2">
            {links.map(({ to, label }) => (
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
