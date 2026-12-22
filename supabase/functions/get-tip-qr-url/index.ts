import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://halal-finder-rust.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getCorsHeaders(req: Request) {
  const origin = req.headers.get('Origin') || '';
  const extraOrigin = Deno.env.get('ALLOWED_ORIGIN') || '';
  const allowedOrigin =
    ALLOWED_ORIGINS.has(origin) || (extraOrigin && origin === extraOrigin)
      ? origin
      : 'https://halal-finder-rust.vercel.app';

  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers':
      'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const body = await req.json().catch(() => null);
    const contributorId =
      typeof body?.contributor_id === 'string'
        ? body.contributor_id.trim()
        : '';
    const qrPath =
      typeof body?.qr_path === 'string' ? body.qr_path.trim() : '';

    if (
      !UUID_RE.test(contributorId) ||
      !qrPath ||
      qrPath.includes('..') ||
      !qrPath.startsWith(`${contributorId}/`)
    ) {
      return new Response(JSON.stringify({ error: 'Invalid request' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // Verify contributor is opted in (tip_public = true), eligible role, and owns qrPath
    const { data: tipRows, error: rpcError } = await adminClient.rpc(
      'get_contributor_tip_info',
      { target_user_id: contributorId }
    );

    const tipInfo = Array.isArray(tipRows) ? tipRows[0] : tipRows;
    if (rpcError || !tipInfo) {
      return new Response(JSON.stringify({ error: 'Not found' }), {
        status: 404,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const allowedPaths = new Set<string>();
    if (typeof tipInfo.tip_qr_url === 'string' && tipInfo.tip_qr_url) {
      allowedPaths.add(tipInfo.tip_qr_url);
    }
    if (Array.isArray(tipInfo.tip_methods)) {
      for (const m of tipInfo.tip_methods) {
        if (m && typeof m.qr_path === 'string' && m.qr_path) {
          allowedPaths.add(m.qr_path);
        }
      }
    }

    if (!allowedPaths.has(qrPath)) {
      return new Response(JSON.stringify({ error: 'Forbidden' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: signedData, error: signError } = await adminClient.storage
      .from('contributor-qr')
      .createSignedUrl(qrPath, 300);

    if (signError || !signedData?.signedUrl) {
      return new Response(JSON.stringify({ error: 'Could not sign QR URL' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(
      JSON.stringify({ signedUrl: signedData.signedUrl, expiresIn: 300 }),
      {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json',
          'Cache-Control': 'private, max-age=240',
        },
      }
    );
  } catch (err) {
    console.error('get-tip-qr-url error:', err);
    return new Response(JSON.stringify({ error: 'Internal error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
