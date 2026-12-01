import { supabase } from './supabase';

// Mengambil data Pusat Integrasi lewat proxy server (/api/data).
// Token login Supabase dikirim sebagai bearer; kunci API tetap di server.
export async function fetchIntegrasi(
  path: string,
  params: Record<string, string | number | undefined> = {},
): Promise<{ data: unknown; count?: number }> {
  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error('Belum login');

  const q = new URLSearchParams({ path });
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') q.set(k, String(v));
  }

  const r = await fetch(`/api/data?${q.toString()}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  const body = (await r.json().catch(() => ({}))) as { data?: unknown; count?: number; error?: string };
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return { data: body.data, count: body.count };
}

/** Rentang default: 30 hari terakhir sampai hari ini (format YYYY-MM-DD). */
export function last30Days(): { from: string; to: string } {
  const to = new Date();
  const from = new Date(Date.now() - 30 * 864e5);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { from: iso(from), to: iso(to) };
}
