/**
 * api.ts — Centralised fetch helpers for the Tyrone backend.
 * Base URL is driven by frontend env settings.
 */

import { getApiUrl } from '../../config';

const BASE = getApiUrl();
const ADMIN_TOKEN_KEY = 'tyrone_admin_token';

export type TicketingUser = {
  id: number;
  display_name: string;
  email: string;
  role: 'engineer' | 'ticket_admin';
  is_active: boolean;
  created_at: string;
};

export { getApiUrl };
export const getAdminToken = () => window.localStorage.getItem(ADMIN_TOKEN_KEY);
export const setAdminToken = (token: string) => window.localStorage.setItem(ADMIN_TOKEN_KEY, token);
export const clearAdminToken = () => window.localStorage.removeItem(ADMIN_TOKEN_KEY);

function buildHeaders(hasBody = false): HeadersInit {
  const token = getAdminToken();
  return {
    ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: buildHeaders(!!body),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const error = new Error(err.detail || 'Request failed') as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
  return res.json();
}

async function reqUpload<T>(path: string, file: File): Promise<T> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: buildHeaders(false),
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    const error = new Error(err.detail || 'Request failed') as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  return res.json();
}

// ── Products ────────────────────────────────────────────────────
export const api = {
  auth: {
    login: (body: { username: string; password: string }) => req<{ token: string; username: string }>('POST', '/auth/admin/login', body),
    me: () => req<{ username: string }>('GET', '/auth/admin/me'),
  },
  ticketingUsers: {
    list: () => req<TicketingUser[]>('GET', '/admin/ticketing/users'),
    create: (body: { display_name: string; email: string; password: string; role: TicketingUser['role'] }) =>
      req<TicketingUser>('POST', '/admin/ticketing/users', body),
    update: (id: number, body: { role: TicketingUser['role'] }) =>
      req<TicketingUser>('PATCH', `/admin/ticketing/users/${id}`, body),
    setActive: (id: number, is_active: boolean) =>
      req<TicketingUser>('PATCH', `/admin/ticketing/users/${id}/status`, { is_active }),
    delete: (id: number) =>
      req<{ message: string }>('DELETE', `/admin/ticketing/users/${id}`),
    resetPassword: (id: number) =>
      req<{ temporary_password: string }>('POST', `/admin/ticketing/users/${id}/reset-password`),
  },
  products: {
    list:   ()                    => req<any[]>('GET',    '/products/'),
    get:    (id: number)          => req<any>  ('GET',    `/products/${id}`),
    full:   (id: number)          => req<any>  ('GET',    `/admin/products/${id}/full`),
    create: (body: any)           => req<any>  ('POST',   '/admin/products', body),
    update: (id: number, b: any)  => req<any>  ('PUT',    `/admin/products/${id}`, b),
    delete: (id: number)          => req<any>  ('DELETE', `/admin/products/${id}`),
    uploadImage: (id: number, slot: string, file: File) => reqUpload<any>(`/admin/products/${id}/image/${slot}`, file),
  },
  specs: {
    add:    (pid: number, b: any) => req<any>  ('POST',   `/admin/products/${pid}/specs`, b),
    update: (id: number, b: any)  => req<any>  ('PUT',    `/admin/specs/${id}`, b),
    delete: (id: number)          => req<any>  ('DELETE', `/admin/specs/${id}`),
  },
  sections: {
    add:    (pid: number, b: any) => req<any>  ('POST',   `/admin/products/${pid}/spec-sections`, b),
    update: (id: number, b: any)  => req<any>  ('PUT',    `/admin/spec-sections/${id}`, b),
    delete: (id: number)          => req<any>  ('DELETE', `/admin/spec-sections/${id}`),
  },
  rows: {
    add:    (sid: number, b: any) => req<any>  ('POST',   `/admin/spec-sections/${sid}/rows`, b),
    update: (id: number, b: any)  => req<any>  ('PUT',    `/admin/spec-rows/${id}`, b),
    delete: (id: number)          => req<any>  ('DELETE', `/admin/spec-rows/${id}`),
  },
  parts: {
    add:    (pid: number, b: any) => req<any>  ('POST',   `/admin/products/${pid}/parts`, b),
    update: (id: number, b: any)  => req<any>  ('PUT',    `/admin/parts/${id}`, b),
    delete: (id: number)          => req<any>  ('DELETE', `/admin/parts/${id}`),
  },
  downloads: {
    add:    (pid: number, b: any) => req<any>  ('POST',   `/admin/products/${pid}/downloads`, b),
    update: (id: number, b: any)  => req<any>  ('PUT',    `/admin/downloads/${id}`, b),
    delete: (id: number)          => req<any>  ('DELETE', `/admin/downloads/${id}`),
    uploadFile: (id: number, file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return fetch(`${BASE}/admin/downloads/${id}/upload`, {
        method: 'POST',
        headers: buildHeaders(false),
        body: formData,
      }).then(res => {
        if (!res.ok) {
          return res.json().then(err => {
            const error = new Error(err.detail || 'Upload failed') as Error & { status?: number };
            error.status = res.status;
            throw error;
          });
        }
        return res.json();
      });
    },
  },
  specifications: {
    full: (id: number) => req<any>('GET', `/specifications/${id}`),
  },
};
