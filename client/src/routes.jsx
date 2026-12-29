import AuthProvider from './components/auth/AuthProvider.jsx';
import RequireUser from './components/auth/RequireUser.jsx';
import Layout from './components/layout/Layout.jsx';
import AuthPage from './pages/AuthPage.jsx';
import BookingDetails from './pages/BookingDetails.jsx';
import Bookings from './pages/Bookings.jsx';
import CinemaDetails from './pages/CinemaDetails.jsx';
import Cinemas from './pages/Cinemas.jsx';
import ErrorPage from './pages/ErrorPage.jsx';
import Help from './pages/Help.jsx';
import Home from './pages/Home.jsx';
import MovieDetails from './pages/MovieDetails.jsx';
import Movies from './pages/Movies.jsx';
import NotFound from './pages/NotFound.jsx';
import Profile from './pages/Profile.jsx';
import SeatSelection from './pages/SeatSelection.jsx';
import SeenFilms from './pages/SeenFilms.jsx';
import Watchlist from './pages/Watchlist.jsx';

// Admin pages are downloaded only when opened, so customers do not wait for them.
const page =
  (load, name = 'default') =>
  async () => ({ Component: (await load())[name] });

export const routes = [
  {
    element: <AuthProvider />,
    hydrateFallbackElement: <p className="p-6">Loading</p>,
    errorElement: <ErrorPage />,
    children: [
      {
        element: <Layout />,
        children: [
          {
            // Page errors render inside the layout so navigation stays usable.
            errorElement: <ErrorPage />,
            children: [
              { index: true, element: <Home /> },
              { path: 'movies', element: <Movies /> },
              { path: 'movies/:id', element: <MovieDetails /> },
              { path: 'cinemas', element: <Cinemas /> },
              { path: 'cinemas/:id', element: <CinemaDetails /> },
              { path: 'shows/:id', element: <SeatSelection /> },
              { path: 'help', element: <Help /> },
              // Clerk adds its own steps below these addresses.
              { path: 'sign-in/*', element: <AuthPage key="sign-in" mode="sign-in" /> },
              { path: 'sign-up/*', element: <AuthPage key="sign-up" mode="sign-up" /> },
              {
                element: <RequireUser />,
                // Clerk adds its own tabs below this address.
                children: [
                  { path: 'profile/*', element: <Profile /> },
                  { path: 'watchlist', element: <Watchlist /> },
                  { path: 'bookings', element: <Bookings /> },
                  { path: 'films-seen', element: <SeenFilms /> },
                  { path: 'bookings/:id', element: <BookingDetails /> },
                ],
              },
              {
                element: <RequireUser admin />,
                children: [
                  {
                    path: 'admin',
                    lazy: page(() => import('./components/admin/AdminLayout.jsx')),
                    children: [
                      { index: true, lazy: page(() => import('./pages/admin/Overview.jsx')) },
                      { path: 'movies', lazy: page(() => import('./pages/admin/Movies.jsx')) },
                      { path: 'movies/new', lazy: page(() => import('./pages/admin/MovieEditor.jsx'), 'NewMovie') },
                      { path: 'movies/import', lazy: page(() => import('./pages/admin/ImportMovie.jsx')) },
                      { path: 'movies/:id', lazy: page(() => import('./pages/admin/MovieEditor.jsx'), 'EditMovie') },
                      { path: 'cinemas', lazy: page(() => import('./pages/admin/Cinemas.jsx')) },
                      { path: 'cinemas/:cinemaId/screens/new', lazy: page(() => import('./pages/admin/Screens.jsx'), 'NewScreen') },
                      { path: 'screens/:id', lazy: page(() => import('./pages/admin/Screens.jsx'), 'EditScreen') },
                      { path: 'shows', lazy: page(() => import('./pages/admin/Shows.jsx')) },
                      { path: 'shows/:id/door', lazy: page(() => import('./pages/admin/DoorList.jsx')) },
                      { path: 'day', lazy: page(() => import('./pages/admin/DayPlan.jsx')) },
                      { path: 'bookings', lazy: page(() => import('./pages/admin/Bookings.jsx')) },
                      { path: 'messages', lazy: page(() => import('./pages/admin/Messages.jsx')) },
                      { path: 'reviews', lazy: page(() => import('./pages/admin/ReportedReviews.jsx')) },
                      { path: 'questions', lazy: page(() => import('./pages/admin/Questions.jsx')) },
                      { path: 'snacks', lazy: page(() => import('./pages/admin/Snacks.jsx')) },
                      { path: 'promos', lazy: page(() => import('./pages/admin/Promos.jsx')) },
                      { path: 'users', lazy: page(() => import('./pages/admin/Users.jsx')) },
                      { path: 'users/:id', lazy: page(() => import('./pages/admin/Customer.jsx')) },
                      { path: 'activity', lazy: page(() => import('./pages/admin/Activity.jsx')) },
                      { path: 'occupancy', lazy: page(() => import('./pages/admin/Occupancy.jsx')) },
                      { path: 'revenue', lazy: page(() => import('./pages/admin/Revenue.jsx')) },
                    ],
                  },
                ],
              },
              { path: '*', element: <NotFound /> },
            ],
          },
        ],
      },
    ],
  },
];
