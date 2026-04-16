export const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:8000";

export async function fetchBackend(path: string, init?: RequestInit) {
  return fetch(`${BACKEND_URL}${path}`, init);
}
