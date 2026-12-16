import { useState, useEffect, useRef } from 'react';
import {
  X,
  Utensils,
  MessageSquare,
  CheckCircle2,
  Clock,
  Star,
  MapPin,
  Loader2,
  ExternalLink,
  QrCode,
  Upload,
  Trash2,
  Award,
  Camera,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { HALAL_STATUS_CONFIG } from '../data/restaurants';
import { compressImage } from '../utils/compressImage';

export default function MyActivityModal({
  isOpen,
  onClose,
  currentUser,
  lang,
  restaurants = [],
  onSelectSpot,
  onAvatarUpdated,
}) {
  const isId = lang === 'id';
  const [activeTab, setActiveTab] = useState('spots'); // 'spots' | 'reviews' | 'qr'
  const [mySpots, setMySpots] = useState([]);
  const [myReviews, setMyReviews] = useState([]);
  const [loading, setLoading] = useState(false);

  // State Profil & QR Tip
  const [profileRole, setProfileRole] = useState('user');
  const [approvedCount, setApprovedCount] = useState(0);
  const [tipQrUrl, setTipQrUrl] = useState('');
  const [tipMethodLabel, setTipMethodLabel] = useState('QRIS (Indonesia)');
  const [tipLink, setTipLink] = useState('');
  const [tipMessage, setTipMessage] = useState('');
  const [uploadingQr, setUploadingQr] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null); // { type: 'success' | 'error', text: string }
  const fileInputRef = useRef(null);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen || !currentUser || !isSupabaseConfigured) return;

    let isMounted = true;
    const fetchUserActivity = async () => {
      setLoading(true);
      setStatusMsg(null);
      try {
        const [spotsRes, reviewsRes, profileRes] = await Promise.all([
          supabase
            .from('restaurants')
            .select('*')
            .eq('user_id', currentUser.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('reviews')
            .select('*')
            .eq('user_id', currentUser.id)
            .order('created_at', { ascending: false }),
          supabase
            .from('profiles')
            .select('*')
            .eq('id', currentUser.id)
            .maybeSingle(),
        ]);

        if (!isMounted) return;
        const spotsData = !spotsRes.error && spotsRes.data ? spotsRes.data : [];
        setMySpots(spotsData);

        if (!reviewsRes.error && reviewsRes.data) {
          setMyReviews(reviewsRes.data);
        }

        const localApproved = spotsData.filter((s) => s.is_approved).length;
        if (!profileRes.error && profileRes.data) {
          const p = profileRes.data;
          const totalApp = Math.max(p.approved_spots_count || 0, localApproved);
          setApprovedCount(totalApp);
          setProfileRole(
            p.role === 'admin'
              ? 'admin'
              : totalApp >= 1
              ? 'contributor'
              : 'user'
          );
          setAvatarUrl(p.avatar_url || currentUser.user_metadata?.avatar_url || '');
          setTipQrUrl(p.tip_qr_url || '');
          setTipMethodLabel(p.tip_method_label || 'QRIS (Indonesia)');
          setTipLink(p.tip_link || '');
          setTipMessage(p.tip_message || '');
        } else {
          setApprovedCount(localApproved);
          setProfileRole(localApproved >= 1 ? 'contributor' : 'user');
          setAvatarUrl(currentUser.user_metadata?.avatar_url || '');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    const timer = setTimeout(() => {
      fetchUserActivity();
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [isOpen, currentUser]);

  if (!isOpen || !currentUser) return null;

  const displayName =
    currentUser.user_metadata?.full_name ||
    currentUser.email?.split('@')[0] ||
    'User';

  const isContributorOrAdmin =
    profileRole === 'contributor' || profileRole === 'admin';

  const formatDate = (isoStr) => {
    if (!isoStr) return '';
    try {
      return new Date(isoStr).toLocaleDateString(isId ? 'id-ID' : 'en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return '';
    }
  };

  const getRestaurantName = (restaurantId) => {
    const found =
      restaurants.find((r) => String(r.id) === String(restaurantId)) ||
      mySpots.find((s) => String(s.id) === String(restaurantId));
    return found?.name || (isId ? 'Restoran Halal' : 'Halal Restaurant');
  };

  const handleQrUpload = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    if (!rawFile.type.startsWith('image/')) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'File harus berupa gambar (JPG/PNG/WebP).'
          : 'File must be an image.',
      });
      return;
    }

    if (rawFile.size > 15 * 1024 * 1024) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'Ukuran file awal maksimal 15MB.'
          : 'Max source file size is 15MB.',
      });
      return;
    }

    setUploadingQr(true);
    setStatusMsg(null);
    try {
      // Kompresi QR ke lebar maks 800px (~150-180 KB) agar tetap tajam saat di-scan
      const compressedFile = await compressImage(rawFile, {
        maxDimension: 800,
        targetMaxKB: 180,
        initialQuality: 0.88,
      });

      const ext = compressedFile.name.split('.').pop() || 'jpg';
      const filePath = `${currentUser.id}/qr-${Date.now()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('contributor-qr')
        .upload(filePath, compressedFile, {
          contentType: compressedFile.type,
          upsert: true,
        });

      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage
        .from('contributor-qr')
        .getPublicUrl(filePath);

      setTipQrUrl(pubData.publicUrl);
      setStatusMsg({
        type: 'success',
        text: isId
          ? `Gambar QR diunggah (${Math.round(
              compressedFile.size / 1024
            )} KB)! Klik Simpan Pengaturan untuk menerapkan.`
          : `QR image uploaded (${Math.round(
              compressedFile.size / 1024
            )} KB)! Click Save Settings to apply.`,
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err.message ||
          (isId ? 'Gagal mengunggah QR.' : 'Failed to upload QR.'),
      });
    } finally {
      setUploadingQr(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAvatarUpload = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    if (!rawFile.type.startsWith('image/')) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'File harus berupa gambar (JPG/PNG/WebP).'
          : 'File must be an image.',
      });
      return;
    }

    if (rawFile.size > 15 * 1024 * 1024) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'Ukuran file awal maksimal 15MB.'
          : 'Max source file size is 15MB.',
      });
      return;
    }

    setUploadingAvatar(true);
    setStatusMsg(null);
    try {
      const compressedFile = await compressImage(rawFile, {
        maxDimension: 400,
        targetMaxKB: 100,
        initialQuality: 0.85,
      });

      const ext = compressedFile.name.split('.').pop() || 'jpg';
      const filePath = `${currentUser.id}/avatar-${Date.now()}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('contributor-qr')
        .upload(filePath, compressedFile, {
          contentType: compressedFile.type,
          upsert: true,
        });

      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage
        .from('contributor-qr')
        .getPublicUrl(filePath);

      const newUrl = pubData.publicUrl;

      const { error: updateErr } = await supabase
        .from('profiles')
        .upsert(
          {
            id: currentUser.id,
            full_name: displayName,
            avatar_url: newUrl,
          },
          { onConflict: 'id' }
        );

      if (updateErr) throw updateErr;

      setAvatarUrl(newUrl);
      onAvatarUpdated?.(newUrl);
      setStatusMsg({
        type: 'success',
        text: isId
          ? 'Foto profil berhasil diperbarui!'
          : 'Profile photo updated!',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err.message ||
          (isId
            ? 'Gagal mengunggah foto profil.'
            : 'Failed to upload profile photo.'),
      });
    } finally {
      setUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleSaveTipSettings = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setStatusMsg(null);

    try {
      const updates = {
        id: currentUser.id,
        full_name: displayName,
        avatar_url: avatarUrl || currentUser.user_metadata?.avatar_url || null,
        tip_qr_url: tipQrUrl.trim() || null,
        tip_method_label: tipMethodLabel.trim() || 'QRIS / E-Wallet',
        tip_link: tipLink.trim() || null,
        tip_message: tipMessage.trim() || null,
      };

      const { error } = await supabase
        .from('profiles')
        .upsert(updates, { onConflict: 'id' });

      if (error) throw error;

      setStatusMsg({
        type: 'success',
        text: isId
          ? 'Pengaturan QR Tip berhasil disimpan!'
          : 'Tip QR settings saved successfully!',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err.message ||
          (isId ? 'Gagal menyimpan profil.' : 'Failed to save profile.'),
      });
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[1150] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88dvh]"
      >
        {/* Header Profil */}
        <div className="p-5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              disabled={uploadingAvatar}
              title={isId ? 'Ganti foto profil' : 'Change profile photo'}
              className="relative group shrink-0 cursor-pointer rounded-full focus:outline-none disabled:opacity-70"
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={displayName}
                  className="w-11 h-11 rounded-full object-cover border-2 border-white/80"
                />
              ) : (
                <div className="w-11 h-11 rounded-full bg-white/20 border-2 border-white/70 flex items-center justify-center font-bold text-base uppercase">
                  {displayName.charAt(0)}
                </div>
              )}
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-white text-emerald-700 shadow-xs flex items-center justify-center border border-emerald-200 group-hover:scale-105 transition">
                {uploadingAvatar ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Camera className="w-3 h-3" />
                )}
              </span>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="font-bold text-base truncate">{displayName}</h2>
                {isContributorOrAdmin && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-300 text-slate-900 shrink-0">
                    {profileRole === 'admin' ? 'Admin' : 'Contributor'}
                  </span>
                )}
              </div>
              <p className="text-xs text-emerald-100 truncate">
                {currentUser.email}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 3 Tab Navigasi */}
        <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50 px-2 pt-1.5 shrink-0">
          <button
            onClick={() => setActiveTab('spots')}
            className={`pb-2.5 pt-1 px-1 text-[11px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'spots'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Utensils className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isId
                ? `Tempat (${mySpots.length})`
                : `Spots (${mySpots.length})`}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('reviews')}
            className={`pb-2.5 pt-1 px-1 text-[11px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'reviews'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isId
                ? `Ulasan (${myReviews.length})`
                : `Reviews (${myReviews.length})`}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('qr')}
            className={`pb-2.5 pt-1 px-1 text-[11px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'qr'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span>{isId ? 'Profil & QR Tip' : 'Tip QR'}</span>
          </button>
        </div>

        {/* Isi Tab */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span className="text-xs">
                {isId ? 'Memuat data akun...' : 'Loading activity...'}
              </span>
            </div>
          ) : activeTab === 'spots' ? (
            mySpots.length === 0 ? (
              <div className="text-center py-10 px-4">
                <p className="text-sm font-semibold text-slate-700">
                  {isId
                    ? 'Belum ada tempat yang diusulkan'
                    : 'No submitted spots yet'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {isId
                    ? 'Usulkan 1 restoran halal untuk membuka lencana Contributor & fitur QR Tip!'
                    : 'Submit 1 halal restaurant to unlock the Contributor badge & Tip QR feature!'}
                </p>
              </div>
            ) : (
              mySpots.map((spot) => {
                const statusCfg =
                  HALAL_STATUS_CONFIG[spot.halal_status] ||
                  HALAL_STATUS_CONFIG.certified;
                const matchedLiveSpot = restaurants.find(
                  (r) => String(r.id) === String(spot.id)
                );

                return (
                  <div
                    key={spot.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      {spot.is_approved ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          {isId ? 'Tayang di Peta' : 'Published'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          <Clock className="w-3 h-3" />
                          {isId ? 'Menunggu Moderasi' : 'Pending Review'}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">
                        {formatDate(spot.created_at)}
                      </span>
                    </div>

                    <div>
                      <h3 className="font-bold text-sm text-slate-900">
                        {spot.name}
                      </h3>
                      <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>
                          {spot.area}, {spot.city} ({spot.country || 'Japan'})
                        </span>
                      </p>
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${statusCfg.badgeBg}`}
                      >
                        {statusCfg.label[lang]}
                      </span>

                      {spot.is_approved && matchedLiveSpot && onSelectSpot && (
                        <button
                          onClick={() => {
                            onClose();
                            onSelectSpot(matchedLiveSpot);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                        >
                          <span>{isId ? 'Lihat di Peta' : 'View on Map'}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )
          ) : activeTab === 'reviews' ? (
            myReviews.length === 0 ? (
              <div className="text-center py-10 px-4">
                <p className="text-sm font-semibold text-slate-700">
                  {isId ? 'Belum ada ulasan ditulis' : 'No reviews written yet'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {isId
                    ? 'Bagikan pengalaman makan dan foto bukti halal di halaman detail restoran.'
                    : 'Share your dining experience and halal proof photos on any restaurant page.'}
                </p>
              </div>
            ) : (
              myReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-slate-900 truncate">
                      {getRestaurantName(rev.restaurant_id)}
                    </span>
                    <div className="flex items-center gap-0.5 text-xs font-bold text-amber-600 shrink-0">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span>{rev.rating}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {rev.comment}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {formatDate(rev.created_at)}
                  </p>
                </div>
              ))
            )
          ) : (
            /* TAB 3: PROFIL & QR TIP */
            <form onSubmit={handleSaveTipSettings} className="space-y-3.5">
              {/* Banner Status Akun */}
              {isContributorOrAdmin ? (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-2.5">
                  <Award className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900">
                    <p className="font-bold">
                      {isId
                        ? `Status: Verified Contributor (${approvedCount} spot tayang)`
                        : `Status: Verified Contributor (${approvedCount} published spots)`}
                    </p>
                    <p className="text-emerald-700 mt-0.5">
                      {isId
                        ? 'Tombol "Ucapkan Terima Kasih" aktif di semua restoran yang kamu kontribusikan.'
                        : 'Your "Say Thanks" Tip QR button is active on all spots you contributed.'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5">
                  <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div className="text-xs text-amber-900">
                    <p className="font-bold">
                      {isId
                        ? 'Status: Akun Reguler (Belum Aktif)'
                        : 'Status: Regular Account (Not Active Yet)'}
                    </p>
                    <p className="text-amber-700 mt-0.5">
                      {isId
                        ? 'Kamu bisa menyiapkan QR sekarang. Tombol Terima Kasih akan otomatis tayang setelah minimal 1 restoran usulanmu disetujui Admin.'
                        : 'You can set up your QR now. The Tip button will automatically go live once at least 1 of your submitted spots is approved.'}
                    </p>
                  </div>
                </div>
              )}

              {statusMsg && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-semibold ${
                    statusMsg.type === 'error'
                      ? 'bg-rose-50 text-rose-700 border border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  }`}
                >
                  {statusMsg.text}
                </div>
              )}

              {/* Upload Gambar QR */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  {isId
                    ? 'Gambar QR Code (QRIS / PayNow / DuitNow / PayPay)'
                    : 'Tip QR Code Image (QRIS / PayNow / DuitNow / PayPay)'}
                </label>

                {tipQrUrl ? (
                  <div className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-3">
                    <img
                      src={tipQrUrl}
                      alt="Contributor QR"
                      className="w-20 h-20 rounded-lg object-contain bg-white border border-slate-200 p-1 shrink-0"
                    />
                    <div className="flex-1 min-w-0 space-y-2">
                      <p className="text-[11px] text-slate-600">
                        {isId
                          ? 'QR siap dipindai pengunjung yang terbantu dengan infomu.'
                          : 'QR ready to be scanned by grateful travelers.'}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                        >
                          {isId ? 'Ganti QR' : 'Replace'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setTipQrUrl('')}
                          className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                          title={isId ? 'Hapus QR' : 'Remove QR'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={uploadingQr}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-5 px-4 rounded-xl border-2 border-dashed border-slate-300 hover:border-emerald-500 bg-slate-50 hover:bg-emerald-50/40 flex flex-col items-center justify-center gap-1.5 text-slate-600 transition cursor-pointer"
                  >
                    {uploadingQr ? (
                      <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
                    ) : (
                      <Upload className="w-5 h-5 text-emerald-600" />
                    )}
                    <span className="text-xs font-bold text-slate-700">
                      {uploadingQr
                        ? isId
                          ? 'Mengunggah gambar QR...'
                          : 'Uploading QR image...'
                        : isId
                        ? 'Unggah Gambar QR (JPG / PNG, maks 2MB)'
                        : 'Upload QR Image (JPG / PNG, max 2MB)'}
                    </span>
                  </button>
                )}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleQrUpload}
                  className="hidden"
                />
              </div>

              {/* Label Metode Pembayaran */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  {isId ? 'Label Metode Pembayaran' : 'Payment Method Label'}
                </label>
                <input
                  type="text"
                  value={tipMethodLabel}
                  onChange={(e) => setTipMethodLabel(e.target.value)}
                  placeholder="Contoh: QRIS (Indonesia) / DuitNow / PayNow"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Link Tip Alternatif */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  {isId
                    ? 'Link Apresiasi Alternatif (Opsional)'
                    : 'Alternative Tip Link (Optional)'}
                </label>
                <input
                  type="url"
                  value={tipLink}
                  onChange={(e) => setTipLink(e.target.value)}
                  placeholder="https://saweria.co/... atau https://ko-fi.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Pesan Singkat untuk Pengunjung */}
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-700">
                  {isId
                    ? 'Pesan Singkat untuk Traveler (Opsional)'
                    : 'Short Note for Travelers (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={tipMessage}
                  onChange={(e) => setTipMessage(e.target.value)}
                  placeholder={
                    isId
                      ? 'Semoga info restoran halalnya membantu perjalananmu! Traktir kopi yuk ☕'
                      : 'Hope this halal spot helped your trip! Buy me a coffee ☕'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-emerald-500 resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile || uploadingQr}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm transition cursor-pointer"
              >
                {savingProfile
                  ? isId
                    ? 'Menyimpan...'
                    : 'Saving...'
                  : isId
                  ? 'Simpan Pengaturan QR Tip'
                  : 'Save Tip QR Settings'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
