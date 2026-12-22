import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ALLOWED_ORIGINS = new Set([
  'https://halal-finder-rust.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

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

async function clearUserFolder(
  supabaseAdmin: ReturnType<typeof createClient>,
  bucket: string,
  userId: string
) {
  const limit = 100;
  const maxBatches = 50;

  // Always list from offset 0 because removed files shift remaining items down
  for (let batch = 0; batch < maxBatches; batch++) {
    const { data: files, error } = await supabaseAdmin.storage
      .from(bucket)
      .list(userId, { limit, offset: 0 });

    if (error || !files || files.length === 0) break;

    const paths = files
      .filter((f) => f.name && f.name !== '.emptyFolderPlaceholder')
      .map((f) => `${userId}/${f.name}`);

    if (paths.length === 0) break;

    const { error: removeError } = await supabaseAdmin.storage
      .from(bucket)
      .remove(paths);

    if (removeError) {
      console.error(`Failed to remove files from ${bucket}:`, removeError);
      break;
    }

    if (files.length < limit) break;
  }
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
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Verifikasi identitas dari JWT pemanggil (jangan pernah percaya user_id dari body)
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userError,
    } = await userClient.auth.getUser();

    if (userError || !user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey);

    // 1. Bersihkan file upload milik user di semua bucket relevan
    await clearUserFolder(adminClient, 'contributor-qr', user.id);
    await clearUserFolder(adminClient, 'avatars', user.id);
    await clearUserFolder(adminClient, 'review-photos', user.id);
    await clearUserFolder(adminClient, 'halal-proofs', user.id);

    // 2. Hapus/anonimkan data pribadi user dan pastikan tidak ada error sebelum hapus Auth
    const { error: verifError } = await adminClient
      .from('spot_verifications')
      .delete()
      .eq('user_id', user.id);
    if (verifError) throw new Error(`spot_verifications cleanup failed: ${verifError.message}`);

    const { error: reviewsError } = await adminClient
      .from('reviews')
      .delete()
      .eq('user_id', user.id);
    if (reviewsError) throw new Error(`reviews cleanup failed: ${reviewsError.message}`);

    const { error: reportsError } = await adminClient
      .from('spot_reports')
      .update({
        contact_name: 'Deleted User',
        contact_info: '[deleted]',
        user_id: null,
      })
      .eq('user_id', user.id);
    if (reportsError) throw new Error(`spot_reports anonymize failed: ${reportsError.message}`);

    const { error: profileError } = await adminClient
      .from('profiles')
      .delete()
      .eq('id', user.id);
    if (profileError) throw new Error(`profiles cleanup failed: ${profileError.message}`);

    // 3. Hapus akun dari Supabase Auth
    const { error: deleteError } = await adminClient.auth.admin.deleteUser(
      user.id
    );
    if (deleteError) {
      return new Response(JSON.stringify({ error: deleteError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    console.error('delete-account error:', err);
    return new Response(JSON.stringify({ error: 'Account deletion failed. Please try again.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
