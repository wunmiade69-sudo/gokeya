export async function onRequest({ env }) {
  const supabaseUrl = env.SUPABASE_URL?.trim();
  const supabaseAnonKey = env.SUPABASE_ANON_KEY?.trim();
  
  function errorResponse(message, status) {
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return errorResponse('GOKEYA is not configured yet.', 503);
  }
  try {
    const parsed = new URL(supabaseUrl);
    if (parsed.protocol !== 'https:' || !parsed.hostname.endsWith('.supabase.co') || parsed.pathname !== '/' || parsed.search || parsed.hash) {
      return errorResponse('The public Supabase URL is invalid.', 500);
    }
  } catch {
    return errorResponse('The public Supabase URL is invalid.', 500);
  }
  return new Response(JSON.stringify({
    supabaseUrl,
    supabaseAnonKey,
    metaPixelId: env.META_PIXEL_ID?.trim() || '',
    gaMeasurementId: env.GA_MEASUREMENT_ID?.trim() || '',
    googleAdsId: env.GOOGLE_ADS_ID?.trim() || '',
    googleAdsConversionLabel: env.GOOGLE_ADS_CONVERSION_LABEL?.trim() || '',
    turnstileSiteKey: env.TURNSTILE_SITE_KEY?.trim() || '',
    merchantDashboardUrl: env.MERCHANT_DASHBOARD_URL?.trim() || '',
  }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
