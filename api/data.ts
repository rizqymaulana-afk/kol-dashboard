// Proxy server ke Pusat Integrasi (/data/v1). Kunci API tidak pernah sampai ke browser.
// Hanya user yang sudah login (token Supabase valid) dan path yang di-allowlist yang diteruskan.
export const config = { runtime: 'edge' };

const BASE = 'https://integrasi-pusat.vercel.app/data/v1';

// path (relatif ke /data/v1) -> scope yang dibutuhkan kunci API
const ALLOWED: Record<string, string> = {
  '/connections': 'connections:read',
  '/overview': 'overview:read',
  '/sync-status': 'sync:read',
  '/seller/orders/shopee': 'seller:read',
  '/seller/orders/tiktok': 'seller:read',
  '/affiliate/creators': 'affiliate:read',
  '/affiliate/tiktok/orders': 'affiliate:read',
  '/affiliate/shopee': 'affiliate:read',
  '/affiliate/shopee/conversion': 'affiliate:read',
  '/affiliate/shopee/optimization': 'affiliate:read',
  '/ams/shop': 'ams:read',
  '/ams/campaigns': 'ams:read',
  '/ams/products': 'ams:read',
  '/ams/contents': 'ams:read',
  '/ams/validation': 'ams:read',
  '/ams/affiliates': 'ams:read',
  '/finance/tiktok': 'finance:read',
};

const PARAMS = ['connection_id', 'from', 'to', 'limit', 'offset', 'platform'];

const VALID: Record<string, RegExp> = {
  connection_id: /^[0-9a-fA-F-]{36}$/,
  from: /^\d{4}-\d{2}-\d{2}$/,
  to: /^\d{4}-\d{2}-\d{2}$/,
  limit: /^\d{1,4}$/,
  offset: /^\d{1,6}$/,
  platform: /^[A-Za-z0-9 ]{1,40}$/,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'GET') return json({ error: 'Metode tidak diizinkan' }, 405);

  const url = new URL(req.url);
  const path = url.searchParams.get('path') ?? '';
  if (!(path in ALLOWED)) return json({ error: 'Path tidak diizinkan' }, 404);

  const sbUrl = process.env.VITE_SUPABASE_URL;
  const anon = process.env.VITE_SUPABASE_ANON_KEY;
  const apiKey = process.env.INTEGRASI_API_KEY;
  if (!sbUrl || !anon) return json({ error: 'Konfigurasi Supabase belum lengkap' }, 500);

  // Hanya user yang sudah login
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
  if (!token) return json({ error: 'Tidak diizinkan' }, 401);
  const who = await fetch(`${sbUrl}/auth/v1/user`, {
    headers: { apikey: anon, authorization: `Bearer ${token}` },
  });
  if (!who.ok) return json({ error: 'Sesi tidak valid' }, 401);
  const user = (await who.json()) as { id?: string };
  if (!user.id) return json({ error: 'Sesi tidak valid' }, 401);

  // Hanya anggota brand aktif dengan role yang boleh melihat data affiliate dan keuangan. Policy memberships_read mengizinkan user membaca baris miliknya sendiri,
  // jadi cek dilakukan dengan token user (bukan kunci service).
  const mem = await fetch(
    `${sbUrl}/rest/v1/app_user_brand_memberships?select=brand_id&user_id=eq.${encodeURIComponent(user.id)}&active=eq.true&role=in.(leader,kol_team,dev,finance,management)&limit=1`,
    { headers: { apikey: anon, authorization: `Bearer ${token}` } },
  );
  const memRows = mem.ok ? ((await mem.json()) as unknown[]) : [];
  if (!Array.isArray(memRows) || memRows.length === 0) return json({ error: 'Akses ditolak: bukan anggota brand aktif' }, 403);

  if (!apiKey) return json({ error: 'INTEGRASI_API_KEY belum diisi di server' }, 409);

  // Hanya parameter yang diizinkan, dengan format yang dicek
  const q = new URLSearchParams();
  for (const p of PARAMS) {
    const v = url.searchParams.get(p);
    if (!v) continue;
    if (!VALID[p].test(v)) return json({ error: `Parameter ${p} tidak valid` }, 400);
    q.set(p, v);
  }

  const upstream = await fetch(`${BASE}${path}?${q.toString()}`, {
    headers: { 'x-api-key': apiKey },
  });
  const text = await upstream.text();
  return new Response(text, {
    status: upstream.status,
    headers: { 'content-type': 'application/json', 'cache-control': 'private, max-age=60' },
  });
}
