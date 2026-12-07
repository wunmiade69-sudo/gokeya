export async function onRequest({ env }) {
  const supabaseUrl = env.SUPABASE_URL?.trim();
  const supabaseAnonKey = env.SUPABASE_ANON_KEY?.trim();
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'X-Content-Type-Options': 'nosniff',
  };
  if (!supabaseUrl || !supabaseAnonKey) {
    return new Response(JSON.stringify({ error: 'Merchant dashboard not configured.' }), {
      status: 503,
      headers: { ...headers, 'Cache-Control': 'no-store' },
    });
  }
  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.supabase.co') || parsed.pathname !== '/') {
      throw new Error('invalid');
    }
  } catch {
    return new Response(JSON.stringify({ error: 'Invalid Supabase URL.' }), {
      status: 500,
      headers: { ...headers, 'Cache-Control': 'no-store' },
    });
  }
  return new Response(JSON.stringify({
    supabaseUrl,
    supabaseAnonKey,
    supportEmail: 'paxisupport@gmail.com',
    customerSiteUrl: env.CUSTOMER_SITE_URL?.trim() || '',
  }), { headers: { ...headers, 'Cache-Control': 'public, max-age=300' } });
}
