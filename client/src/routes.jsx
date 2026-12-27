import Layout from './components/layout/Layout.jsx';
import ErrorPage from './pages/ErrorPage.jsx';
import Home from './pages/Home.jsx';
import NotFound from './pages/NotFound.jsx';

export const routes = [
  {
    element: <Layout />,
    errorElement: <ErrorPage />,
    children: [
      {
        // Page errors render inside the layout so navigation stays usable.
        errorElement: <ErrorPage />,
        children: [
          { index: true, element: <Home /> },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
];
