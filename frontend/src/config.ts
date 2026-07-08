const DEFAULT_API_PORT = import.meta.env.VITE_API_PORT || '9801';
const EXPLICIT_API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export function getApiUrl(): string {
  if (EXPLICIT_API_BASE_URL) {
    return EXPLICIT_API_BASE_URL;
  }

  return `http://${window.location.hostname}:${DEFAULT_API_PORT}`;
}
