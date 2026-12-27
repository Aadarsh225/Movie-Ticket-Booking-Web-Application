import axios from 'axios';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api', timeout: 15000 });

// Turns any request failure into something a page can show.
export function describeError(error) {
  const { code, message } = error.response?.data?.error ?? {};
  return {
    status: error.response?.status,
    code,
    message: message ?? 'The server could not be reached. Check your connection and try again.',
  };
}
