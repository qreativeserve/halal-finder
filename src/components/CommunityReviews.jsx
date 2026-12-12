import { useState, useEffect } from 'react';
import {
  Star,
  Camera,
  Send,
  Loader2,
  CheckCircle2,
  MessageSquarePlus,
  X,
} from 'lucide-react';
import { UI_TEXT } from '../data/restaurants';
import {
  supabase,
  isSupabaseConfigured,
  uploadProofImage,
} from '../lib/supabase';

// Contoh ulasan komunitas bawaan untuk demo awal
const INITIAL_SAMPLE_REVIEWS = {
  'resto-1': [
    {
      id: 'rev-sample-1',
      restaurant_id: 'resto-1',
      reviewer_name: 'Rizky Pratama (Bandung)',
      rating: 5,
      comment:
        'Chicken paitan ramen and gyoza taste super authentic. Official halal certificate is displayed right next to the ticket vending machine.',
      verification_tag: 'cert_seen',
      proof_image_url: null,
      created_at: '2026-11-18T09:30:00Z',
    },
    {
      id: 'rev-sample-2',
      restaurant_id: 'resto-1',
      reviewer_name: 'Aisyah (Kuala Lumpur)',
      rating: 5,
      comment:
        'Friendly staff who speak basic English. Small prayer space available upstairs with clean wudu area.',
      verification_tag: 'prayer_friendly',
      proof_image_url: null,
      created_at: '2026-12-02T14:15:00Z',
    },
  ],
  'resto-2': [
    {
      id: 'rev-sample-3',
      restaurant_id: 'resto-2',
      reviewer_name: 'Fajar Nugroho (Jakarta)',
      rating: 5,
      comment:
        'Great stop after visiting Senso-ji Temple. Confirmed with staff that all sauces and broth are 100% alcohol-free.',
      verification_tag: 'staff_confirmed',
      proof_image_url: null,
      created_at: '2026-11-25T12:00:00Z',
    },
  ],
};

export default function CommunityReviews({
  restaurantId,
  lang,
  currentUser,
  onRequireLogin,
  onReviewAdded,
}) {
  const t = UI_TEXT[lang];
  const storageKey = `halalfinder_reviews_${restaurantId}`;

  const [reviews, setReviews] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [showForm, setShowForm] = useState(false);

  // State form ulasan baru
  const [reviewerName, setReviewerName] = useState(
    () =>
      currentUser?.user_metadata?.full_name ||
      currentUser?.email?.split('@')[0] ||
      ''
  );
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [verificationTag, setVerificationTag] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Muat ulasan dari Supabase (atau fallback ke cache lokal + contoh)
  useEffect(() => {
    let isMounted = true;

    async function fetchReviews() {
      const localSamples = INITIAL_SAMPLE_REVIEWS[restaurantId] || [];
      let cachedLocal = [];
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) cachedLocal = JSON.parse(raw);
      } catch {
        // Abaikan error localStorage
      }

      if (isSupabaseConfigured) {
        const { data, error } = await supabase
          .from('reviews')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('created_at', { ascending: false });

        if (isMounted) {
          if (!error && data) {
            setReviews([...data, ...localSamples]);
          } else {
            setReviews([...cachedLocal, ...localSamples]);
          }
          setLoadingList(false);
        }
      } else if (isMounted) {
        setReviews([...cachedLocal, ...localSamples]);
        setLoadingList(false);
      }
    }

    fetchReviews();
    return () => {
      isMounted = false;
    };
  }, [restaurantId, storageKey]);

  const handleToggleReviewForm = () => {
    if (showForm) {
      setShowForm(false);
      return;
    }

    if (isSupabaseConfigured && !currentUser && onRequireLogin) {
      onRequireLogin(() => setShowForm(true));
      return;
    }

    setShowForm(true);
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewerName.trim() || !comment.trim()) return;

    setSubmitting(true);
    setErrorMsg('');

    try {
      let proofUrl = null;
      if (photoFile) {
        if (isSupabaseConfigured) {
          proofUrl = await uploadProofImage(photoFile);
        } else {
          // Pratinjau lokal sementara jika .env Supabase belum terpasang
          proofUrl = URL.createObjectURL(photoFile);
        }
      }

      const newReviewPayload = {
        user_id: currentUser?.id || null,
        restaurant_id: restaurantId,
        reviewer_name: reviewerName.trim(),
        rating: Number(rating),
        comment: comment.trim(),
        verification_tag: verificationTag || null,
        proof_image_url: proofUrl,
      };

      let savedReview = {
        ...newReviewPayload,
        id: `local-rev-${Date.now()}`,
        created_at: new Date().toISOString(),
      };

      if (isSupabaseConfigured) {
        const { data, error } = await supabase
          .from('reviews')
          .insert([newReviewPayload])
          .select()
          .single();

        if (error) throw error;
        if (data) savedReview = data;
      } else {
        // Simpan ke cache lokal jika berjalan offline / tanpa Supabase
        try {
          const existing = JSON.parse(localStorage.getItem(storageKey) || '[]');
          localStorage.setItem(
            storageKey,
            JSON.stringify([savedReview, ...existing])
          );
        } catch {
          // Abaikan
        }
      }

      setReviews((prev) => [savedReview, ...prev]);

      // Perbarui angka rating & jumlah ulasan pada kartu restoran
      if (onReviewAdded) {
        onReviewAdded(restaurantId, Number(rating));
      }

      // Reset form
      setReviewerName('');
      setRating(5);
      setComment('');
      setVerificationTag('');
      setPhotoFile(null);
      setShowForm(false);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to post review. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (isoString) => {
    try {
      return new Date(isoString).toLocaleDateString(
        lang === 'id' ? 'id-ID' : 'en-US',
        { day: 'numeric', month: 'short', year: 'numeric' }
      );
    } catch {
      return '';
    }
  };

  return (
    <div className="pt-3 border-t border-slate-200 space-y-3">
      {/* Header Bagian Ulasan */}
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
          <span>{t.reviewsSectionTitle}</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px]">
            {reviews.length}
          </span>
        </h3>

        <button
          type="button"
          onClick={handleToggleReviewForm}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition cursor-pointer ${
            showForm
              ? 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              : 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
          }`}
        >
          {showForm ? (
            <>
              <X className="w-3.5 h-3.5" />
              {t.cancelReviewBtn}
            </>
          ) : (
            <>
              <MessageSquarePlus className="w-3.5 h-3.5" />
              {t.writeReviewBtn}
            </>
          )}
        </button>
      </div>

      {/* Form Tambah Ulasan & Bukti Foto */}
      {showForm && (
        <form
          onSubmit={handleSubmitReview}
          className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3 text-xs"
        >
          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Pilih Bintang Rating + Nama */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <input
              required
              type="text"
              value={reviewerName}
              onChange={(e) => setReviewerName(e.target.value)}
              placeholder={t.reviewerNamePlaceholder}
              className="flex-1 px-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-emerald-500 outline-none"
            />

            <div className="flex items-center gap-1 bg-white px-2.5 py-1.5 rounded-lg border border-slate-200 self-start">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  className="p-0.5 cursor-pointer"
                >
                  <Star
                    className={`w-4 h-4 ${
                      star <= rating
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>

          {/* Label Konfirmasi Cepat */}
          <div>
            <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
              {t.reviewTagLabel}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(t.reviewTags).map(([tagKey, tagLabel]) => (
                <button
                  key={tagKey}
                  type="button"
                  onClick={() =>
                    setVerificationTag(
                      verificationTag === tagKey ? '' : tagKey
                    )
                  }
                  className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition cursor-pointer ${
                    verificationTag === tagKey
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {tagLabel}
                </button>
              ))}
            </div>
          </div>

          {/* Komentar Ulasan */}
          <textarea
            required
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t.reviewCommentPlaceholder}
            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-emerald-500 outline-none"
          />

          {/* Unggah Foto Bukti + Tombol Kirim */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-dashed border-slate-300 hover:border-emerald-500 text-slate-600 cursor-pointer transition max-w-[230px]">
              <Camera className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="truncate text-[11px]">
                {photoFile ? photoFile.name : t.uploadReviewPhoto}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 ml-auto"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {t.postingReviewBtn}
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  {t.postReviewBtn}
                </>
              )}
            </button>
          </div>
        </form>
      )}

      {/* Daftar Ulasan Komunitas */}
      {loadingList ? (
        <div className="py-4 flex justify-center text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      ) : reviews.length === 0 ? (
        <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
          {t.noReviewsYet}
        </p>
      ) : (
        <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
          {reviews.map((rev) => (
            <div
              key={rev.id}
              className="p-3 rounded-xl bg-slate-50/80 border border-slate-200/80 space-y-1.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800">
                  {rev.reviewer_name}
                </span>
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: rev.rating }).map((_, idx) => (
                      <Star
                        key={idx}
                        className="w-3 h-3 fill-amber-400 text-amber-400"
                      />
                    ))}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {formatDate(rev.created_at)}
                  </span>
                </div>
              </div>

              {/* Lencana Konfirmasi */}
              {rev.verification_tag && t.reviewTags[rev.verification_tag] && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  {t.reviewTags[rev.verification_tag]}
                </span>
              )}

              <p className="text-slate-600 leading-relaxed">{rev.comment}</p>

              {/* Foto Bukti dari Wisatawan */}
              {rev.proof_image_url && (
                <div className="pt-1">
                  <a
                    href={rev.proof_image_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block relative group"
                  >
                    <img
                      src={rev.proof_image_url}
                      alt="Community halal proof"
                      className="h-24 w-36 object-cover rounded-lg border border-slate-300 group-hover:opacity-90 transition"
                    />
                    <span className="absolute bottom-1 left-1 bg-slate-900/75 text-white text-[9px] px-1.5 py-0.5 rounded">
                      {t.photoProofBadge}
                    </span>
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
