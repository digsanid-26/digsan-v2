/** Media helpers shared by every admin/app page.
    Uploads are stored server-side as RELATIVE urls (/api/uploads/...) so the
    same database works in dev and prod. Anything rendered in the browser must
    pass through mediaUrl() — a bare relative url would resolve against the web
    host (digsan.id) instead of the API host (api.digsan.id) and show broken. */

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

/** API origin without the /api suffix, e.g. https://api.digsan.id */
export const apiHost = () => API_URL.replace(/\/api\/?$/, '');

/** Absolute url for a stored upload. Passes through http(s) and blob: urls. */
export function mediaUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (/^(https?:)?\/\//.test(url) || url.startsWith('blob:') || url.startsWith('data:')) return url;
  return `${apiHost()}${url.startsWith('/') ? url : `/${url}`}`;
}

export interface MediaAsset {
  id: string; fileName: string; originalName: string; url: string;
  mimeType: string; size: number; createdAt: string;
  uploadedBy?: { name: string } | null;
}
