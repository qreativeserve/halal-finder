import { createClient } from '@supabase/supabase-js';
import { compressImage } from '../utils/compressImage';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null;

const ALLOWED_PROOF_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const MAX_PROOF_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

// Helper untuk mengunggah foto sertifikat halal atau foto makanan
export async function uploadProofImage(file, userId = null) {
  if (!supabase || !file) return null;

  if (!ALLOWED_PROOF_MIME_TYPES.has(file.type)) {
    throw new Error('Format file harus JPG, PNG, atau WEBP.');
  }

  if (file.size > MAX_PROOF_FILE_BYTES) {
    throw new Error('Ukuran file maksimal 5 MB.');
  }

  let fileToUpload = file;
  try {
    fileToUpload = await compressImage(file, {
      maxWidth: 1400,
      maxHeight: 1400,
      quality: 0.82,
    });
  } catch {
    // Gunakan file asli jika kompresi canvas tidak didukung
    fileToUpload = file;
  }

  const extMap = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  };
  const safeExt = extMap[fileToUpload.type] || extMap[file.type] || 'jpg';
  const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${safeExt}`;
  const folder = userId ? String(userId) : 'submissions';
  const filePath = `${folder}/${fileName}`;

  const { error: uploadError } = await supabase.storage
    .from('halal-proofs')
    .upload(filePath, fileToUpload, {
      contentType: fileToUpload.type || file.type,
      upsert: false,
    });

  if (uploadError) {
    throw uploadError;
  }

  const { data } = supabase.storage
    .from('halal-proofs')
    .getPublicUrl(filePath);

  return data.publicUrl;
}
