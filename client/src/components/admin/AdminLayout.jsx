import { NavLink, Outlet } from 'react-router';

// Pages are added here as they are built, so no link leads nowhere.
const links = [
  { to: '/admin', label: 'Overview' },
  { to: '/admin/movies', label: 'Movies' },
  { to: '/admin/cinemas', label: 'Cinemas' },
  { to: '/admin/shows', label: 'Showtimes' },
  { to: '/admin/day', label: 'Day plan' },
  { to: '/admin/bookings', label: 'Bookings' },
  { to: '/admin/messages', label: 'Messages' },
  { to: '/admin/reviews', label: 'Reported reviews' },
  { to: '/admin/questions', label: 'Common questions' },
  { to: '/admin/snacks', label: 'Snacks' },
  { to: '/admin/promos', label: 'Promo codes' },
  { to: '/admin/users', label: 'Users' },
  { to: '/admin/revenue', label: 'Revenue' },
  { to: '/admin/occupancy', label: 'Seats sold' },
  { to: '/admin/activity', label: 'Activity' },
];

const linkClass = ({ isActive }) =>
  `flex min-h-11 items-center rounded-md px-4 font-medium whitespace-nowrap ${isActive ? 'bg-velvet text-screen' : 'text-haze hover:text-screen'}`;

export default function AdminLayout() {
  return (
    <div className="mx-auto max-w-7xl gap-10 px-4 pt-6 sm:px-6 lg:flex lg:pt-10">
      <nav aria-label="Admin" className="lg:w-44 lg:shrink-0 print:hidden">
        <ul className="flex flex-wrap gap-1 lg:sticky lg:top-24 lg:flex-col">
          {links.map(({ to, label }) => (
            <li key={to}>
              <NavLink to={to} end={to === '/admin'} className={linkClass}>
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-6 min-w-0 flex-1 lg:mt-0">
        <Outlet />
      </div>
    </div>
  );
}
