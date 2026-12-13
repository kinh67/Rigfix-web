const TOKEN_KEY = 'rigifix_token';
const EMAIL_KEY = 'rigifix_login_email';
const apiBaseUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const apiConfigured = Boolean(apiBaseUrl);

export function getApiSetupMessage() {
  return 'Set VITE_API_URL in your .env file to the URL of the PHP API (for example, http://localhost/Rigifx_web/api), then restart the Vite server.';
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setApiToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getSavedLoginEmail() {
  return localStorage.getItem(EMAIL_KEY) || '';
}

export function setSavedLoginEmail(email) {
  if (email) localStorage.setItem(EMAIL_KEY, email);
  else localStorage.removeItem(EMAIL_KEY);
}

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest(route, { method = 'GET', body } = {}) {
  if (!apiConfigured) throw new ApiError(getApiSetupMessage());

  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getStoredToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${apiBaseUrl}/index.php?route=${encodeURIComponent(route)}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    });
  } catch {
    throw new ApiError('Unable to reach the RigiFix service. Check your connection and try again.');
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new ApiError('The server returned an invalid response. Please try again later.', response.status);
  }

  if (!response.ok) {
    if (response.status === 401 && token) {
      setApiToken(null);
      window.dispatchEvent(new CustomEvent('rigifix:session-expired'));
    }
    throw new ApiError(data?.error || 'Something went wrong. Please try again.', response.status);
  }
  return data;
}
