import { Outlet, ScrollRestoration } from 'react-router';
import Footer from './Footer.jsx';
import Header from './Header.jsx';
import Notice from './Notice.jsx';

export default function Layout() {
  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="sr-only z-50 rounded-md bg-marquee px-4 py-2 font-semibold text-ink focus:not-sr-only focus:absolute focus:m-3">
        Skip to content
      </a>
      <Header />
      <Notice />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      <Footer />
      <ScrollRestoration />
    </div>
  );
}
