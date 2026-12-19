import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

async function clearUserFolder(
  supabaseAdmin: ReturnType<typeof createClient>,
  bucket: string,
  userId: string
) {
  let offset = 0;
  const limit = 100;
  while (true) {
    const { data: files, error } = await supabaseAdmin.storage
      .from(bucket)
      .list(userId, { limit, offset });
    if (error || !files || files.length === 0) break;
    const paths = files.map((f) => `${userId}/${f.name}`);
    await supabaseAdmin.storage.from(bucket).remove(paths);
    if (files.length < limit) break;
    offset += limit;
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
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

    // 1. Bersihkan file upload milik user (avatar & QR ada di bucket 'contributor-qr')
    await clearUserFolder(adminClient, 'contributor-qr', user.id);
    await clearUserFolder(adminClient, 'avatars', user.id);
    await clearUserFolder(adminClient, 'review-photos', user.id);

    // 2. Hapus/anonimkan data pribadi user
    await adminClient.from('spot_verifications').delete().eq('user_id', user.id);
    await adminClient.from('reviews').delete().eq('user_id', user.id);
    await adminClient
      .from('spot_reports')
      .update({
        contact_name: 'Deleted User',
        contact_info: '[deleted]',
        user_id: null,
      })
      .eq('user_id', user.id);
    await adminClient.from('profiles').delete().eq('id', user.id);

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
    return new Response(JSON.stringify({ error: String(err) }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
