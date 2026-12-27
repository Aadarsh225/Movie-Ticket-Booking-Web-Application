import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import ToastProvider from './context/ToastProvider.jsx';
import { routes } from './routes.jsx';

const router = createBrowserRouter(routes);

export default function App() {
  return (
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>
  );
}
