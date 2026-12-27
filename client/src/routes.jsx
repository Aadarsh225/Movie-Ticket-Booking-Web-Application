import AdminLayout from './components/admin/AdminLayout.jsx';
import AuthProvider from './components/auth/AuthProvider.jsx';
import RequireUser from './components/auth/RequireUser.jsx';
import Layout from './components/layout/Layout.jsx';
import AuthPage from './pages/AuthPage.jsx';
import BookingDetails from './pages/BookingDetails.jsx';
import Bookings from './pages/Bookings.jsx';
import ErrorPage from './pages/ErrorPage.jsx';
import Home from './pages/Home.jsx';
import MovieDetails from './pages/MovieDetails.jsx';
import Movies from './pages/Movies.jsx';
import NotFound from './pages/NotFound.jsx';
import Profile from './pages/Profile.jsx';
import SeatSelection from './pages/SeatSelection.jsx';
import Cinemas from './pages/admin/Cinemas.jsx';
import { EditMovie, NewMovie } from './pages/admin/MovieEditor.jsx';
import AdminMovies from './pages/admin/Movies.jsx';
import Overview from './pages/admin/Overview.jsx';
import Revenue from './pages/admin/Revenue.jsx';
import { EditScreen, NewScreen } from './pages/admin/Screens.jsx';
import Shows from './pages/admin/Shows.jsx';
import Users from './pages/admin/Users.jsx';

export const routes = [
  {
    element: <AuthProvider />,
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
              { path: 'shows/:id', element: <SeatSelection /> },
              // Clerk adds its own steps below these addresses.
              { path: 'sign-in/*', element: <AuthPage key="sign-in" mode="sign-in" /> },
              { path: 'sign-up/*', element: <AuthPage key="sign-up" mode="sign-up" /> },
              {
                element: <RequireUser />,
                // Clerk adds its own tabs below this address.
                children: [
                  { path: 'profile/*', element: <Profile /> },
                  { path: 'bookings', element: <Bookings /> },
                  { path: 'bookings/:id', element: <BookingDetails /> },
                ],
              },
              {
                element: <RequireUser admin />,
                children: [
                  {
                    path: 'admin',
                    element: <AdminLayout />,
                    children: [
                      { index: true, element: <Overview /> },
                      { path: 'movies', element: <AdminMovies /> },
                      { path: 'movies/new', element: <NewMovie /> },
                      { path: 'movies/:id', element: <EditMovie /> },
                      { path: 'cinemas', element: <Cinemas /> },
                      { path: 'cinemas/:cinemaId/screens/new', element: <NewScreen /> },
                      { path: 'screens/:id', element: <EditScreen /> },
                      { path: 'shows', element: <Shows /> },
                      { path: 'users', element: <Users /> },
                      { path: 'revenue', element: <Revenue /> },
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
