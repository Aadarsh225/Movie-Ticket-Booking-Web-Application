import { render, screen } from '@testing-library/react';
import App from '../src/App.jsx';

test('renders the application', () => {
  render(<App />);
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Movie Ticket Booking');
});
