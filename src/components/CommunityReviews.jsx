import { useState, useEffect, useRef } from 'react';
import {
  Star,
  Camera,
  Send,
  Loader2,
  CheckCircle2,
  MessageSquarePlus,
  X,
  Image as ImageIcon,
  ZoomIn,
  Flag,
} from 'lucide-react';
import { UI_TEXT } from '../data/restaurants';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { compressImage } from '../utils/compressImage';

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
      photo_urls: [],
      photo_tag: null,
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
      photo_urls: [],
      photo_tag: null,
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
      photo_urls: [],
      photo_tag: null,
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
  const isId = lang === 'id';
  const storageKey = `halalfinder_reviews_${restaurantId}`;

  const [reviews, setReviews] = useState([]);
  const [loadingList, setLoadingList] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [reviewerName, setReviewerName] = useState(
    () =>
      currentUser?.user_metadata?.full_name ||
      currentUser?.email?.split('@')[0] ||
      ''
  );
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [verificationTag, setVerificationTag] = useState('');

  // State multi-foto bukti halal (maksimal 2 foto) & lightbox
  const [reviewFiles, setReviewFiles] = useState([]);
  const [reviewPreviews, setReviewPreviews] = useState([]);
  const [photoTag, setPhotoTag] = useState('certificate');
  const [uploadingReviewPhotos, setUploadingReviewPhotos] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const reviewPhotoInputRef = useRef(null);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [reportedReviewIds, setReportedReviewIds] = useState({});
  const [reportingId, setReportingId] = useState(null);

  const handleReportReview = async (rev) => {
    if (!currentUser) {
      onRequireLogin?.();
      return;
    }
    if (!isSupabaseConfigured || reportingId || reportedReviewIds[rev.id]) {
      return;
    }
    setReportingId(rev.id);
    try {
      const { error } = await supabase.from('spot_reports').insert([
        {
          restaurant_id: String(restaurantId),
          restaurant_name: `Review by ${rev.reviewer_name || 'User'}`,
          report_type: 'review_abuse',
          contact_name:
            currentUser.user_metadata?.full_name ||
            currentUser.email?.split('@')[0] ||
            'User',
          contact_info: currentUser.email || '',
          suggested_value: String(rev.id),
          message: `Reported review (${rev.rating}★): ${(rev.comment || '').slice(0, 200)}`,
          status: 'pending',
          user_id: currentUser.id,
        },
      ]);
      if (!error) {
        setReportedReviewIds((prev) => ({ ...prev, [rev.id]: true }));
      }
    } finally {
      setReportingId(null);
    }
  };

  const PHOTO_TAG_LABELS = {
    certificate: isId ? 'Sertifikat / Logo Halal' : 'Halal Cert / Logo',
    menu: isId ? 'Menu & Bahan' : 'Menu & Ingredients',
    prayer_room: isId ? 'Musala / Wudu' : 'Prayer Room',
    food: isId ? 'Hidangan' : 'Food Dish',
  };

  useEffect(() => {
    let isMounted = true;

    async function fetchReviews() {
      const localSamples = INITIAL_SAMPLE_REVIEWS[restaurantId] || [];
      let cachedLocal = [];
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) cachedLocal = JSON.parse(raw);
      } catch {
        // Abaikan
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

  const handleSelectReviewPhotos = async (e) => {
    const chosen = Array.from(e.target.files || []);
    if (!chosen.length) return;

    const remainingSlots = 2 - reviewFiles.length;
    const candidates = chosen
      .filter((f) => f.type.startsWith('image/') && f.size <= 15 * 1024 * 1024)
      .slice(0, remainingSlots);

    if (!candidates.length) {
      if (reviewPhotoInputRef.current) reviewPhotoInputRef.current.value = '';
      return;
    }

    setUploadingReviewPhotos(true);
    try {
      const compressedList = await Promise.all(
        candidates.map((file) =>
          compressImage(file, {
            maxDimension: 1280,
            targetMaxKB: 220,
            initialQuality: 0.82,
          })
        )
      );

      const combined = [...reviewFiles, ...compressedList].slice(0, 2);
      reviewPreviews.forEach((url) => URL.revokeObjectURL(url));
      setReviewFiles(combined);
      setReviewPreviews(combined.map((f) => URL.createObjectURL(f)));
    } finally {
      setUploadingReviewPhotos(false);
      if (reviewPhotoInputRef.current) reviewPhotoInputRef.current.value = '';
    }
  };

  const handleRemoveReviewPhoto = (idx) => {
    URL.revokeObjectURL(reviewPreviews[idx]);
    setReviewFiles((prev) => prev.filter((_, i) => i !== idx));
    setReviewPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!reviewerName.trim() || !comment.trim()) return;

    setSubmitting(true);
    setErrorMsg('');

    try {
      let uploadedPhotoUrls = [];
      if (reviewFiles.length > 0) {
        if (isSupabaseConfigured && currentUser) {
          setUploadingReviewPhotos(true);
          try {
            for (const file of reviewFiles) {
              const ext = file.name.split('.').pop() || 'jpg';
              const path = `${currentUser.id}/${restaurantId}-${Date.now()}-${Math.random()
                .toString(36)
                .slice(2, 7)}.${ext}`;

              const { error: upErr } = await supabase.storage
                .from('review-photos')
                .upload(path, file, {
                  contentType: file.type,
                  upsert: false,
                });

              if (upErr) throw upErr;

              const { data: pub } = supabase.storage
                .from('review-photos')
                .getPublicUrl(path);

              if (pub?.publicUrl) {
                uploadedPhotoUrls.push(pub.publicUrl);
              }
            }
          } finally {
            setUploadingReviewPhotos(false);
          }
        } else {
          uploadedPhotoUrls = reviewFiles.map((f) => URL.createObjectURL(f));
        }
      }

      const newReviewPayload = {
        user_id: currentUser?.id || null,
        restaurant_id: String(restaurantId),
        reviewer_name: reviewerName.trim(),
        rating: Number(rating),
        comment: comment.trim(),
        verification_tag: verificationTag || null,
        photo_urls: uploadedPhotoUrls,
        photo_tag: uploadedPhotoUrls.length > 0 ? photoTag : null,
        proof_image_url: uploadedPhotoUrls[0] || null,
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

      if (onReviewAdded) {
        onReviewAdded(restaurantId, Number(rating));
      }

      reviewPreviews.forEach((url) => URL.revokeObjectURL(url));
      setReviewFiles([]);
      setReviewPreviews([]);
      setRating(5);
      setComment('');
      setVerificationTag('');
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

          <textarea
            required
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={t.reviewCommentPlaceholder}
            className="w-full px-3 py-2 rounded-lg bg-white border border-slate-300 focus:border-emerald-500 outline-none"
          />

          {/* Input Multi-Foto Bukti Halal + Kategori */}
          <div className="space-y-2 pt-0.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={reviewFiles.length >= 2 || uploadingReviewPhotos}
                onClick={() => reviewPhotoInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-white border border-dashed border-slate-300 hover:border-emerald-500 disabled:opacity-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  {isId
                    ? `Tambah Foto Bukti (${reviewFiles.length}/2)`
                    : `Add Proof Photo (${reviewFiles.length}/2)`}
                </span>
              </button>

              {reviewFiles.length > 0 && (
                <select
                  value={photoTag}
                  onChange={(e) => setPhotoTag(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-[11px] font-semibold text-slate-700 focus:outline-none focus:border-emerald-500"
                >
                  {Object.entries(PHOTO_TAG_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="submit"
                disabled={submitting || uploadingReviewPhotos}
                className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60 ml-auto"
              >
                {submitting || uploadingReviewPhotos ? (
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

            <input
              ref={reviewPhotoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleSelectReviewPhotos}
              className="hidden"
            />

            {reviewPreviews.length > 0 && (
              <div className="flex items-center gap-2">
                {reviewPreviews.map((src, idx) => (
                  <div
                    key={src}
                    className="relative w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0"
                  >
                    <img
                      src={src}
                      alt={`Preview ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveReviewPhoto(idx)}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/75 text-white text-[10px] flex items-center justify-center cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      )}

      {loadingList ? (
        <div className="py-4 flex justify-center text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      ) : reviews.length === 0 ? (
        <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-100 text-center">
          {t.noReviewsYet}
        </p>
      ) : (
        <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
          {reviews.map((rev) => {
            const photos =
              Array.isArray(rev.photo_urls) && rev.photo_urls.length > 0
                ? rev.photo_urls
                : rev.proof_image_url
                ? [rev.proof_image_url]
                : [];

            return (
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
                    <button
                      type="button"
                      disabled={
                        reportingId === rev.id ||
                        Boolean(reportedReviewIds[rev.id])
                      }
                      onClick={() => handleReportReview(rev)}
                      title={
                        reportedReviewIds[rev.id]
                          ? isId
                            ? 'Ulasan dilaporkan'
                            : 'Reported'
                          : isId
                          ? 'Laporkan ulasan'
                          : 'Report review'
                      }
                      className={`p-1 rounded-md transition cursor-pointer disabled:cursor-default ${
                        reportedReviewIds[rev.id]
                          ? 'text-amber-600 bg-amber-50'
                          : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                      }`}
                    >
                      <Flag className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {rev.verification_tag && t.reviewTags[rev.verification_tag] && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                    <CheckCircle2 className="w-3 h-3" />
                    {t.reviewTags[rev.verification_tag]}
                  </span>
                )}

                <p className="text-slate-600 leading-relaxed">{rev.comment}</p>

                {photos.length > 0 && (
                  <div className="pt-1.5 space-y-1.5">
                    {rev.photo_tag && PHOTO_TAG_LABELS[rev.photo_tag] && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <ImageIcon className="w-3 h-3" />
                        {PHOTO_TAG_LABELS[rev.photo_tag]}
                      </span>
                    )}
                    <div className="flex items-center gap-2">
                      {photos.map((url, idx) => (
                        <button
                          key={`${rev.id}-photo-${idx}`}
                          type="button"
                          onClick={() => setLightboxUrl(url)}
                          className="group relative w-20 h-20 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0 cursor-pointer"
                        >
                          <img
                            src={url}
                            alt="Halal proof"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                          <span className="absolute bottom-1 right-1 p-1 rounded-md bg-slate-900/65 text-white opacity-90">
                            <ZoomIn className="w-3 h-3" />
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Lightbox Layar Penuh */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs z-[1300] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-2xl w-full flex flex-col items-center"
          >
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              className="self-end mb-2 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer"
            >
              {isId ? 'Tutup ✕' : 'Close ✕'}
            </button>
            <img
              src={lightboxUrl}
              alt="Full proof"
              className="max-h-[80dvh] w-auto rounded-2xl shadow-2xl border border-white/15 object-contain bg-slate-900"
            />
          </div>
        </div>
      )}
    </div>
  );
}
