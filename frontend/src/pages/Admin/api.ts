/**
 * api.ts — Centralised fetch helpers for the Tyrone backend.
 * Base URL dynamically uses the current hostname and points to port 8000.
 */

const BASE = `http://${window.location.hostname}:8000`;

// Helper function to get the API base URL
export const getApiUrl = () => BASE;

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Request failed');
  }
  return res.json();
}

async function reqUpload<T>(path: string, file: File): Promise<T> {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || 'Request failed');
  }

  return res.json();
}

// ── Products ────────────────────────────────────────────────────
export const api = {
  products: {
    list:   ()                    => req<any[]>('GET',    '/products/'),
    get:    (id: number)          => req<any>  ('GET',    `/products/${id}`),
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
        body: formData,
      }).then(res => {
        if (!res.ok) {
          return res.json().then(err => {
            throw new Error(err.detail || 'Upload failed');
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
