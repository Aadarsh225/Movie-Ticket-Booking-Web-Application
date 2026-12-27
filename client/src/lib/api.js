import axios from 'axios';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api', timeout: 15000 });

let getToken = null;

// UserProvider supplies the function that returns the signed-in customer's current token.
export function setTokenSource(source) {
  getToken = source;
}

api.interceptors.request.use(async (config) => {
  const token = await getToken?.();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Turns any request failure into something a page can show.
export function describeError(error) {
  const { code, message, details } = error.response?.data?.error ?? {};
  return {
    status: error.response?.status,
    code,
    details,
    message: message ?? 'The server could not be reached. Check your connection and try again.',
  };
}

// The server's message about one form field, including its parts, such as `cast.0.name` for `cast`.
export const fieldError = (error, name) => error?.details?.find?.(({ field }) => field === name || field.startsWith(`${name}.`))?.message;
