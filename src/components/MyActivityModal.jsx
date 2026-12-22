import { useState, useEffect, useRef, useMemo } from 'react';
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
  ZoomIn,
  Pencil,
  Plus,
  Bookmark,
  AlertTriangle,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { HALAL_STATUS_CONFIG } from '../data/restaurants';
import { compressImage } from '../utils/compressImage';

const TIP_METHOD_PRESETS = [
  'QRIS',
  'Ko-fi',
  'PayPal',
  'PayNow',
  'DuitNow',
  'Saweria',
];

function createTipMethod(overrides = {}) {
  return {
    id:
      overrides.id ||
      `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: overrides.label ?? 'QRIS',
    link: overrides.link ?? '',
    qr_url: overrides.qr_url ?? '',
  };
}

export default function MyActivityModal({
  isOpen,
  onClose,
  currentUser,
  lang,
  restaurants = [],
  savedIds = [],
  onToggleSave,
  onSelectSpot,
  onFocusSpot,
  onAvatarUpdated,
  onProfileUpdated,
  onAccountDeleted,
  onNavigate,
}) {
  const isId = lang === 'id';
  const [activeTab, setActiveTab] = useState('spots'); // 'spots' | 'reviews' | 'qr'
  const [mySpots, setMySpots] = useState([]);
  const [myReviews, setMyReviews] = useState([]);
  const [loading, setLoading] = useState(false);

  // State Profil & QR Tip
  const [profileRole, setProfileRole] = useState('user');
  const [approvedCount, setApprovedCount] = useState(0);
  const [tipMethods, setTipMethods] = useState(() => [
    createTipMethod({ label: 'QRIS (Indonesia)' }),
  ]);
  const [tipMessage, setTipMessage] = useState('');
  const [tipPublic, setTipPublic] = useState(false);
  const [signedQrPreviews, setSignedQrPreviews] = useState({});
  const [uploadingQrId, setUploadingQrId] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [statusMsg, setStatusMsg] = useState(null); // { type: 'success' | 'error', text: string }
  const fileInputRef = useRef(null);
  const activeUploadMethodIdRef = useRef(null);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const avatarInputRef = useRef(null);
  const [fullName, setFullName] = useState('');
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [editNameInput, setEditNameInput] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  // State Crop Foto Profil (1:1 bulat)
  const PREVIEW_SIZE = 240;
  const OUTPUT_SIZE = 400;
  const [cropSrc, setCropSrc] = useState('');
  const [cropImgSize, setCropImgSize] = useState({ w: 0, h: 0 });
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffset, setCropOffset] = useState({ x: 0, y: 0 });
  const [cropError, setCropError] = useState('');

  useEffect(() => {
    if (!isOpen || !isSupabaseConfigured || !currentUser?.id) return;

    const extractQrPath = (val) => {
      if (typeof val !== 'string') return '';
      const trimmed = val.trim();
      if (!trimmed) return '';
      const marker = '/storage/v1/object/public/contributor-qr/';
      const idx = trimmed.indexOf(marker);
      if (idx !== -1) {
        return trimmed.slice(idx + marker.length).split('?')[0].replace(/^\/+/, '');
      }
      if (/^https?:\/\//i.test(trimmed)) return '';
      return trimmed.split('?')[0].replace(/^\/+/, '');
    };

    const pending = tipMethods.filter((m) => {
      const raw = m?.qr_url;
      if (!raw || signedQrPreviews[raw]) return false;
      return Boolean(extractQrPath(raw));
    });

    if (pending.length === 0) return;

    let active = true;
    const timer = setTimeout(async () => {
      const pairs = await Promise.all(
        pending.map(async (m) => {
          const path = extractQrPath(m.qr_url);
          if (!path) return [m.qr_url, ''];
          const { data } = await supabase.storage
            .from('contributor-qr')
            .createSignedUrl(path, 3600);
          return [m.qr_url, data?.signedUrl || ''];
        })
      );
      if (!active) return;
      const next = {};
      for (const [raw, signed] of pairs) {
        if (signed) next[raw] = signed;
      }
      if (Object.keys(next).length > 0) {
        setSignedQrPreviews((prev) => ({ ...prev, ...next }));
      }
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, currentUser?.id, tipMethods, signedQrPreviews]);
  const dragStateRef = useRef({
    dragging: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });
  const cropImgRef = useRef(null);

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
          supabase.rpc('get_my_profile_private'),
        ]);

        if (!isMounted) return;
        const spotsData = !spotsRes.error && spotsRes.data ? spotsRes.data : [];
        setMySpots(spotsData);

        if (!reviewsRes.error && reviewsRes.data) {
          setMyReviews(reviewsRes.data);
        }

        const localApproved = spotsData.filter((s) => s.is_approved).length;
        const privateProfile = Array.isArray(profileRes.data)
          ? profileRes.data[0]
          : profileRes.data;
        if (!profileRes.error && privateProfile) {
          const p = privateProfile;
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
          setFullName(
            p.full_name ||
              currentUser.user_metadata?.full_name ||
              currentUser.email?.split('@')[0] ||
              'User'
          );
          if (Array.isArray(p.tip_methods) && p.tip_methods.length > 0) {
            setTipMethods(
              p.tip_methods.slice(0, 3).map((m) =>
                createTipMethod({
                  id: m.id,
                  label: m.label || 'Tip',
                  link: m.link || '',
                  qr_url: m.qr_url || '',
                })
              )
            );
          } else if (p.tip_link || p.tip_qr_url) {
            setTipMethods([
              createTipMethod({
                label: p.tip_method_label || 'QRIS (Indonesia)',
                link: p.tip_link || '',
                qr_url: p.tip_qr_url || '',
              }),
            ]);
          } else {
            setTipMethods([
              createTipMethod({
                label: p.tip_method_label || 'QRIS (Indonesia)',
              }),
            ]);
          }
          setTipMessage(p.tip_message || '');
          setTipPublic(Boolean(p.tip_public));
        } else {
          setApprovedCount(localApproved);
          setProfileRole(localApproved >= 1 ? 'contributor' : 'user');
          setAvatarUrl(currentUser.user_metadata?.avatar_url || '');
          setFullName(
            currentUser.user_metadata?.full_name ||
              currentUser.email?.split('@')[0] ||
              'User'
          );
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

  const savedSpots = useMemo(() => {
    if (!savedIds.length || !restaurants.length) return [];
    const idSet = new Set(savedIds.map(String));
    return restaurants.filter((r) => idSet.has(String(r.id)));
  }, [restaurants, savedIds]);

  if (!isOpen || !currentUser) return null;

  const displayName =
    fullName ||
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

  const handleViewOnMap = (spot) => {
    (onFocusSpot || onSelectSpot)?.(spot);
    onClose();
  };

  const getRestaurantName = (restaurantId) => {
    const found =
      restaurants.find((r) => String(r.id) === String(restaurantId)) ||
      mySpots.find((s) => String(s.id) === String(restaurantId));
    return found?.name || (isId ? 'Restoran Halal' : 'Halal Restaurant');
  };

  const handleQrUpload = async (e) => {
    const rawFile = e.target.files?.[0];
    const targetMethodId = activeUploadMethodIdRef.current || tipMethods[0]?.id;
    if (!rawFile || !targetMethodId) return;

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

    setUploadingQrId(targetMethodId);
    setStatusMsg(null);
    try {
      // Kompresi QR ke lebar maks 800px (~150-180 KB) agar tetap tajam saat di-scan
      const compressedFile = await compressImage(rawFile, {
        maxDimension: 800,
        targetMaxKB: 180,
        initialQuality: 0.88,
      });

      const filePath = `${currentUser.id}/qr-${targetMethodId}-${Date.now()}.jpg`;

      const { error: uploadErr } = await supabase.storage
        .from('contributor-qr')
        .upload(filePath, compressedFile, {
          contentType: compressedFile.type || 'image/jpeg',
          upsert: true,
        });

      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage
        .from('contributor-qr')
        .getPublicUrl(filePath);

      setTipMethods((prev) =>
        prev.map((m) =>
          m.id === targetMethodId ? { ...m, qr_url: pubData.publicUrl } : m
        )
      );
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
      setUploadingQrId(null);
      activeUploadMethodIdRef.current = null;
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUpdateMethod = (id, patch) => {
    setTipMethods((prev) =>
      prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
    );
  };

  const handleAddMethod = () => {
    if (tipMethods.length >= 3) return;
    const usedLabels = new Set(
      tipMethods.map((m) => m.label.trim().toLowerCase())
    );
    const nextPreset =
      TIP_METHOD_PRESETS.find((p) => !usedLabels.has(p.toLowerCase())) ||
      'PayPal';
    setTipMethods((prev) => [...prev, createTipMethod({ label: nextPreset })]);
  };

  const handleRemoveMethod = (id) => {
    if (tipMethods.length <= 1) return;
    setTipMethods((prev) => prev.filter((m) => m.id !== id));
  };

  const clampCropOffset = (x, y, zoomVal, imgW, imgH) => {
    if (!imgW || !imgH) return { x: 0, y: 0 };
    const baseScale = Math.max(PREVIEW_SIZE / imgW, PREVIEW_SIZE / imgH);
    const displayW = imgW * baseScale * zoomVal;
    const displayH = imgH * baseScale * zoomVal;
    const maxX = Math.max(0, (displayW - PREVIEW_SIZE) / 2);
    const maxY = Math.max(0, (displayH - PREVIEW_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const closeCropModal = () => {
    if (cropSrc && cropSrc.startsWith('blob:')) {
      URL.revokeObjectURL(cropSrc);
    }
    setCropSrc('');
    setCropImgSize({ w: 0, h: 0 });
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
    setCropError('');
    if (avatarInputRef.current) avatarInputRef.current.value = '';
  };

  const readFileAsDataUrl = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsDataURL(file);
    });

  const handleAvatarFileSelect = async (e) => {
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    const lowerName = (rawFile.name || '').toLowerCase();
    const isHeic =
      rawFile.type === 'image/heic' ||
      rawFile.type === 'image/heif' ||
      lowerName.endsWith('.heic') ||
      lowerName.endsWith('.heif');

    if (isHeic) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'Format HEIC belum didukung langsung. Pilih foto JPG, PNG, atau WebP.'
          : 'HEIC format is not supported directly. Please choose JPG, PNG, or WebP.',
      });
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      return;
    }

    if (rawFile.type && !rawFile.type.startsWith('image/')) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'File harus berupa gambar (JPG/PNG/WebP).'
          : 'File must be an image (JPG/PNG/WebP).',
      });
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      return;
    }

    if (rawFile.size > 15 * 1024 * 1024) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'Ukuran file awal maksimal 15MB.'
          : 'Max source file size is 15MB.',
      });
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      return;
    }

    if (cropSrc && cropSrc.startsWith('blob:')) {
      URL.revokeObjectURL(cropSrc);
    }

    setStatusMsg(null);
    setCropError('');

    let previewUrl = '';
    try {
      const preppedFile = await compressImage(rawFile, {
        maxDimension: 1200,
        targetMaxKB: 500,
        initialQuality: 0.9,
      });
      previewUrl = URL.createObjectURL(preppedFile);
    } catch {
      try {
        previewUrl = await readFileAsDataUrl(rawFile);
      } catch {
        setStatusMsg({
          type: 'error',
          text: isId
            ? 'Gagal membaca gambar. Coba format JPG/PNG/WebP.'
            : 'Failed to read image. Please try JPG/PNG/WebP.',
        });
        if (avatarInputRef.current) avatarInputRef.current.value = '';
        return;
      }
    }

    if (!previewUrl) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'Format gambar tidak didukung browser (coba JPG/PNG/WebP).'
          : 'Image format is not supported by this browser (try JPG/PNG/WebP).',
      });
      if (avatarInputRef.current) avatarInputRef.current.value = '';
      return;
    }

    setCropSrc(previewUrl);
    setCropImgSize({ w: 0, h: 0 });
    setCropZoom(1);
    setCropOffset({ x: 0, y: 0 });
  };

  const handleCropPointerDown = (e) => {
    if (!cropImgSize.w) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: cropOffset.x,
      originY: cropOffset.y,
    };
  };

  const handleCropPointerMove = (e) => {
    if (!dragStateRef.current.dragging) return;
    const dx = e.clientX - dragStateRef.current.startX;
    const dy = e.clientY - dragStateRef.current.startY;
    setCropOffset(
      clampCropOffset(
        dragStateRef.current.originX + dx,
        dragStateRef.current.originY + dy,
        cropZoom,
        cropImgSize.w,
        cropImgSize.h
      )
    );
  };

  const handleCropPointerUp = (e) => {
    if (!dragStateRef.current.dragging) return;
    dragStateRef.current.dragging = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleZoomChange = (newZoom) => {
    setCropZoom(newZoom);
    setCropOffset((prev) =>
      clampCropOffset(prev.x, prev.y, newZoom, cropImgSize.w, cropImgSize.h)
    );
  };

  const handleApplyAvatarCrop = async () => {
    const imgEl = cropImgRef.current;
    if (!imgEl || !cropImgSize.w || !cropImgSize.h) return;

    setUploadingAvatar(true);
    setStatusMsg(null);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas not supported');

      const baseScale = Math.max(
        PREVIEW_SIZE / cropImgSize.w,
        PREVIEW_SIZE / cropImgSize.h
      );
      const displayW = cropImgSize.w * baseScale * cropZoom;
      const displayH = cropImgSize.h * baseScale * cropZoom;
      const ratio = OUTPUT_SIZE / PREVIEW_SIZE;

      const drawW = displayW * ratio;
      const drawH = displayH * ratio;
      const drawX = ((PREVIEW_SIZE - displayW) / 2 + cropOffset.x) * ratio;
      const drawY = ((PREVIEW_SIZE - displayH) / 2 + cropOffset.y) * ratio;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.drawImage(imgEl, drawX, drawY, drawW, drawH);

      const blob = await new Promise((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error('Failed to render cropped image'));
          },
          'image/jpeg',
          0.88
        );
      });

      const croppedFile = new File([blob], 'avatar.jpg', {
        type: 'image/jpeg',
      });

      const finalFile = await compressImage(croppedFile, {
        maxDimension: 400,
        targetMaxKB: 100,
        initialQuality: 0.88,
      });

      const filePath = `${currentUser.id}/avatar-${Date.now()}.jpg`;

      const { error: uploadErr } = await supabase.storage
        .from('avatars')
        .upload(filePath, finalFile, {
          contentType: finalFile.type || 'image/jpeg',
          upsert: true,
        });

      if (uploadErr) throw uploadErr;

      const { data: pubData } = supabase.storage
        .from('avatars')
        .getPublicUrl(filePath);

      const newUrl = pubData.publicUrl;

      const { error: updateErr } = await supabase
        .from('profiles')
        .update({
          full_name: displayName,
          avatar_url: newUrl,
        })
        .eq('id', currentUser.id);

      if (updateErr) throw updateErr;

      setAvatarUrl(newUrl);
      onAvatarUpdated?.(newUrl);
      closeCropModal();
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
    }
  };

  const handleStartEditProfile = () => {
    setEditNameInput(displayName);
    setIsEditingProfile(true);
    setStatusMsg(null);
  };

  const handleSaveProfileName = async (e) => {
    e?.preventDefault();
    const trimmedName = editNameInput.trim().slice(0, 50);
    if (!trimmedName) {
      setStatusMsg({
        type: 'error',
        text: isId
          ? 'Nama tampilan tidak boleh kosong.'
          : 'Display name cannot be empty.',
      });
      return;
    }

    setSavingName(true);
    setStatusMsg(null);
    try {
      const { error: profileErr } = await supabase
        .from('profiles')
        .upsert(
          {
            id: currentUser.id,
            full_name: trimmedName,
          },
          { onConflict: 'id' }
        );

      if (profileErr) throw profileErr;

      const { error: authErr } = await supabase.auth.updateUser({
        data: {
          full_name: trimmedName,
          name: trimmedName,
        },
      });

      if (authErr) throw authErr;

      setFullName(trimmedName);
      setIsEditingProfile(false);
      onProfileUpdated?.({ fullName: trimmedName });
      setStatusMsg({
        type: 'success',
        text: isId
          ? 'Nama profil berhasil diperbarui!'
          : 'Profile name updated!',
      });
    } catch (err) {
      setStatusMsg({
        type: 'error',
        text:
          err.message ||
          (isId ? 'Gagal memperbarui nama profil.' : 'Failed to update name.'),
      });
    } finally {
      setSavingName(false);
    }
  };

  const requiredConfirmWord = isId ? 'HAPUS' : 'DELETE';

  const handleDeleteAccount = async (e) => {
    e.preventDefault();
    if (
      !isSupabaseConfigured ||
      deletingAccount ||
      deleteConfirmText.trim().toUpperCase() !== requiredConfirmWord
    ) {
      return;
    }

    setDeletingAccount(true);
    setDeleteError('');
    try {
      const { data, error } = await supabase.functions.invoke('delete-account');
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      try {
        localStorage.removeItem(`halalfinder_saved_${currentUser.id}`);
      } catch {
        // Abaikan
      }

      await supabase.auth.signOut();
      setShowDeleteAccountModal(false);
      setDeleteConfirmText('');
      onClose();
      onAccountDeleted?.();
    } catch (err) {
      setDeleteError(
        err.message ||
          (isId
            ? 'Gagal menghapus akun. Silakan coba lagi.'
            : 'Failed to delete account. Please try again.')
      );
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleSaveTipSettings = async (e) => {
    e.preventDefault();
    setSavingProfile(true);
    setStatusMsg(null);

    try {
      const cleanedMethods = tipMethods
        .slice(0, 3)
        .map((m) => ({
          id: m.id,
          label: (m.label || '').trim() || 'Tip',
          link: (m.link || '').trim(),
          qr_url: (m.qr_url || '').trim(),
        }))
        .filter((m) => m.link || m.qr_url);

      const primary = cleanedMethods[0] || {
        label: (tipMethods[0]?.label || '').trim() || 'QRIS / E-Wallet',
        link: '',
        qr_url: '',
      };

      const updates = {
        tip_public: tipPublic,
        tip_methods: cleanedMethods,
        tip_method_label: primary.label,
        tip_qr_url: primary.qr_url || null,
        tip_link: primary.link || null,
        tip_message: tipMessage.trim() || null,
      };

      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', currentUser.id);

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
                onChange={handleAvatarFileSelect}
                className="hidden"
              />
            </button>
            <div className="min-w-0 flex-1">
              {isEditingProfile ? (
                <form onSubmit={handleSaveProfileName} className="space-y-1.5">
                  <input
                    type="text"
                    value={editNameInput}
                    onChange={(e) => setEditNameInput(e.target.value)}
                    maxLength={50}
                    required
                    autoFocus
                    disabled={savingName}
                    placeholder={isId ? 'Nama tampilan...' : 'Display name...'}
                    className="w-full px-2.5 py-1 rounded-lg bg-white text-slate-900 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-300"
                  />
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="submit"
                      disabled={savingName}
                      className="px-2.5 py-1 rounded-md bg-amber-300 hover:bg-amber-200 text-slate-900 text-[11px] font-bold transition cursor-pointer disabled:opacity-60"
                    >
                      {savingName
                        ? isId
                          ? 'Menyimpan...'
                          : 'Saving...'
                        : isId
                        ? 'Simpan'
                        : 'Save'}
                    </button>
                    <button
                      type="button"
                      disabled={savingName}
                      onClick={() => setIsEditingProfile(false)}
                      className="px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold transition cursor-pointer disabled:opacity-60"
                    >
                      {isId ? 'Batal' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      disabled={savingName || uploadingAvatar}
                      onClick={() => avatarInputRef.current?.click()}
                      className="px-2 py-1 rounded-md bg-white/15 hover:bg-white/25 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
                    >
                      <Camera className="w-3 h-3" />
                      <span>{isId ? 'Ganti Foto' : 'Change Photo'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-bold text-base truncate">
                      {displayName}
                    </h2>
                    <button
                      type="button"
                      onClick={handleStartEditProfile}
                      title={isId ? 'Edit Profil' : 'Edit Profile'}
                      className="p-1 rounded-md hover:bg-white/20 text-emerald-100 hover:text-white transition cursor-pointer shrink-0"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {isContributorOrAdmin && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-300 text-slate-900 shrink-0">
                        {profileRole === 'admin' ? 'Admin' : 'Contributor'}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-emerald-100 truncate">
                    {currentUser.email}
                  </p>
                </>
              )}
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Tab Navigasi */}
        <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50 px-1.5 pt-1.5 shrink-0">
          <button
            onClick={() => setActiveTab('spots')}
            className={`pb-2.5 pt-1 px-1 text-[10px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1 whitespace-nowrap transition cursor-pointer ${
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
            className={`pb-2.5 pt-1 px-1 text-[10px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1 whitespace-nowrap transition cursor-pointer ${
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
            onClick={() => setActiveTab('saved')}
            className={`pb-2.5 pt-1 px-1 text-[10px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'saved'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            <span>
              {isId
                ? `Tersimpan (${savedSpots.length})`
                : `Saved (${savedSpots.length})`}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('qr')}
            className={`pb-2.5 pt-1 px-1 text-[10px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1 whitespace-nowrap transition cursor-pointer ${
              activeTab === 'qr'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span>{isId ? 'Tip QR' : 'Tip QR'}</span>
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

                      {spot.is_approved && (onFocusSpot || onSelectSpot) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleViewOnMap(matchedLiveSpot || spot);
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
          ) : activeTab === 'saved' ? (
            savedSpots.length === 0 ? (
              <div className="text-center py-10 px-4">
                <p className="text-sm font-semibold text-slate-700">
                  {isId ? 'Belum ada restoran tersimpan' : 'No saved spots yet'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {isId
                    ? 'Ketuk ikon bookmark di kartu atau halaman detail restoran untuk menyimpannya di sini.'
                    : 'Tap the bookmark icon on any restaurant card or detail page to save it here.'}
                </p>
              </div>
            ) : (
              savedSpots.map((spot) => {
                const statusCfg =
                  HALAL_STATUS_CONFIG[spot.halalStatus] ||
                  HALAL_STATUS_CONFIG.certified;
                return (
                  <div
                    key={spot.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-slate-900 truncate">
                          {spot.name}
                        </h3>
                        <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span className="truncate">
                            {spot.area}, {spot.city} ({spot.country || 'Japan'})
                          </span>
                        </p>
                      </div>
                      {onToggleSave && (
                        <button
                          type="button"
                          onClick={() => onToggleSave(spot.id)}
                          title={isId ? 'Hapus dari tersimpan' : 'Remove'}
                          className="p-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-600 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 transition cursor-pointer shrink-0"
                        >
                          <Bookmark className="w-3.5 h-3.5 fill-current" />
                        </button>
                      )}
                    </div>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${statusCfg.badgeBg}`}
                      >
                        {statusCfg.label[lang]}
                      </span>

                      {(onFocusSpot || onSelectSpot) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            handleViewOnMap(spot);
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
          ) : (
            /* TAB 3: PROFIL & QR TIP */
            <>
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

              {/* Daftar Multi-Metode Tip & QR (Maks 3) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">
                    {isId
                      ? `Metode Tip & QR (${tipMethods.length}/3)`
                      : `Tip & QR Methods (${tipMethods.length}/3)`}
                  </span>
                  {tipMethods.length < 3 && (
                    <button
                      type="button"
                      onClick={handleAddMethod}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{isId ? 'Tambah Metode' : 'Add Method'}</span>
                    </button>
                  )}
                </div>

                {tipMethods.map((method, idx) => {
                  const isUploadingThis = uploadingQrId === method.id;
                  return (
                    <div
                      key={method.id}
                      className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-emerald-800 uppercase tracking-wide">
                          {isId ? `Metode #${idx + 1}` : `Method #${idx + 1}`}
                        </span>
                        {tipMethods.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMethod(method.id)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>{isId ? 'Hapus' : 'Remove'}</span>
                          </button>
                        )}
                      </div>

                      {/* Preset Cepat & Input Label */}
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-bold text-slate-700">
                          {isId ? 'Nama / Label Metode' : 'Method Name / Label'}
                        </label>
                        <div className="flex flex-wrap gap-1">
                          {TIP_METHOD_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                handleUpdateMethod(method.id, { label: preset })
                              }
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition cursor-pointer ${
                                method.label.toLowerCase() ===
                                preset.toLowerCase()
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white text-slate-600 border-slate-200 hover:border-emerald-400'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <input
                          type="text"
                          value={method.label}
                          onChange={(e) =>
                            handleUpdateMethod(method.id, {
                              label: e.target.value,
                            })
                          }
                          placeholder="Contoh: Ko-fi, PayPal, QRIS, PayNow"
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      {/* Link Tip (Opsional) */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold text-slate-700">
                          {isId ? 'Link Tip (Opsional)' : 'Tip Link (Optional)'}
                        </label>
                        <input
                          type="url"
                          value={method.link}
                          onChange={(e) =>
                            handleUpdateMethod(method.id, {
                              link: e.target.value,
                            })
                          }
                          placeholder="https://ko-fi.com/... atau https://paypal.me/..."
                          className="w-full px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-emerald-500"
                        />
                      </div>

                      {/* Upload Gambar QR (Opsional) */}
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold text-slate-700">
                          {isId
                            ? 'Gambar QR (Opsional)'
                            : 'QR Image (Optional)'}
                        </label>
                        {method.qr_url ? (
                          <div className="p-2.5 rounded-lg border border-slate-200 bg-white flex items-center gap-3">
                            {signedQrPreviews[method.qr_url] ? (
                              <img
                                src={signedQrPreviews[method.qr_url]}
                                alt={`${method.label} QR`}
                                className="w-16 h-16 rounded-lg object-contain bg-white border border-slate-100 p-0.5 shrink-0"
                              />
                            ) : (
                              <div className="w-16 h-16 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0">
                                <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                              </div>
                            )}
                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                disabled={Boolean(uploadingQrId)}
                                onClick={() => {
                                  activeUploadMethodIdRef.current = method.id;
                                  fileInputRef.current?.click();
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-60"
                              >
                                {isUploadingThis
                                  ? isId
                                    ? 'Mengunggah...'
                                    : 'Uploading...'
                                  : isId
                                  ? 'Ganti QR'
                                  : 'Replace'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateMethod(method.id, { qr_url: '' })
                                }
                                className="p-1.5 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 cursor-pointer"
                                title={isId ? 'Hapus QR' : 'Remove QR'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={Boolean(uploadingQrId)}
                            onClick={() => {
                              activeUploadMethodIdRef.current = method.id;
                              fileInputRef.current?.click();
                            }}
                            className="w-full py-3 px-3 rounded-lg border border-dashed border-slate-300 hover:border-emerald-500 bg-white hover:bg-emerald-50/40 flex items-center justify-center gap-2 text-slate-600 transition cursor-pointer disabled:opacity-60"
                          >
                            {isUploadingThis ? (
                              <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                            ) : (
                              <Upload className="w-4 h-4 text-emerald-600" />
                            )}
                            <span className="text-xs font-bold text-slate-700">
                              {isUploadingThis
                                ? isId
                                  ? 'Mengunggah gambar QR...'
                                  : 'Uploading QR image...'
                                : isId
                                ? 'Unggah Gambar QR (JPG / PNG)'
                                : 'Upload QR Image (JPG / PNG)'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleQrUpload}
                  className="hidden"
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

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tipPublic}
                  onChange={(e) => setTipPublic(e.target.checked)}
                  className="mt-0.5 rounded border-emerald-400 text-emerald-600 focus:ring-emerald-500"
                />
                <span className="text-xs text-slate-700 leading-relaxed">
                  <strong className="block text-slate-900">
                    {isId
                      ? 'Tampilkan tombol apresiasi (Tip) ke publik'
                      : 'Show voluntary tip button publicly'}
                  </strong>
                  {isId
                    ? 'Aktifkan agar link/QR apresiasimu tampil di kartu kontributor & leaderboard.'
                    : 'Enable to display your tip link/QR on contributor cards and the leaderboard.'}
                </span>
              </label>

              <button
                type="submit"
                disabled={savingProfile || Boolean(uploadingQrId)}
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

            {/* Zona Berbahaya: Hapus Akun Permanen */}
            <div className="mt-4 pt-4 border-t border-slate-200">
              <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <p className="font-bold text-rose-900">
                      {isId ? 'Hapus Akun Permanen' : 'Delete Account Permanently'}
                    </p>
                    <p className="text-[11px] text-rose-700 mt-0.5 leading-relaxed">
                      {isId
                        ? 'Menghapus profil, file avatar/QR, dan akun login Anda secara permanen. Tindakan ini tidak dapat dibatalkan.'
                        : 'Permanently removes your profile, uploaded avatar/QR files, and login account. This action cannot be undone.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteConfirmText('');
                    setDeleteError('');
                    setShowDeleteAccountModal(true);
                  }}
                  className="w-full py-2 px-3 rounded-xl border border-rose-300 bg-white hover:bg-rose-600 hover:text-white text-rose-700 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>
                    {isId ? 'Hapus Akun Saya' : 'Delete My Account'}
                  </span>
                </button>
              </div>

              <div className="pt-3 flex items-center justify-center gap-2 text-[11px] text-slate-400 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate?.('/privacy');
                  }}
                  className="hover:text-emerald-700 hover:underline cursor-pointer"
                >
                  {isId ? 'Kebijakan Privasi' : 'Privacy Policy'}
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate?.('/terms');
                  }}
                  className="hover:text-emerald-700 hover:underline cursor-pointer"
                >
                  {isId ? 'Ketentuan' : 'Terms'}
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigate?.('/delete-account');
                  }}
                  className="hover:text-rose-600 hover:underline cursor-pointer"
                >
                  {isId ? 'Hapus Akun' : 'Delete Account'}
                </button>
              </div>
            </div>
            </>
          )}
        </div>
      </div>

      {/* Modal Overlay Crop & Penyesuaian Foto Profil (1:1 Bulat) */}
      {cropSrc && (
        <div
          onClick={uploadingAvatar ? undefined : closeCropModal}
          className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-[1200] flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-xs w-full p-5 shadow-2xl border border-slate-200 space-y-4"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900">
                  {isId ? 'Sesuaikan Foto Profil' : 'Adjust Profile Photo'}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isId
                    ? 'Geser dan perbesar agar pas di lingkaran.'
                    : 'Drag and zoom to fit inside the circle.'}
                </p>
              </div>
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={closeCropModal}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Area Preview 240x240px dengan Bingkai Lingkaran */}
            <div className="flex justify-center">
              <div
                onPointerDown={handleCropPointerDown}
                onPointerMove={handleCropPointerMove}
                onPointerUp={handleCropPointerUp}
                onPointerCancel={handleCropPointerUp}
                style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}
                className="relative overflow-hidden rounded-2xl bg-slate-900 select-none touch-none cursor-grab active:cursor-grabbing"
              >
                {cropError ? (
                  <div className="w-full h-full flex items-center justify-center p-4 text-center text-xs text-rose-200 bg-slate-900">
                    {cropError}
                  </div>
                ) : (
                  <img
                    ref={cropImgRef}
                    src={cropSrc}
                    alt="Crop preview"
                    draggable={false}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      if (!img.naturalWidth || !img.naturalHeight) {
                        setCropError(
                          isId
                            ? 'Format gambar tidak didukung browser (coba JPG/PNG/WebP).'
                            : 'Image format is not supported by this browser (try JPG/PNG/WebP).'
                        );
                        return;
                      }
                      setCropImgSize({
                        w: img.naturalWidth,
                        h: img.naturalHeight,
                      });
                    }}
                    onError={() => {
                      setCropError(
                        isId
                          ? 'Gambar tidak dapat dimuat. Gunakan format JPG, PNG, atau WebP.'
                          : 'Unable to load image. Please use JPG, PNG, or WebP.'
                      );
                    }}
                    className={
                      !cropImgSize.w || !cropImgSize.h
                        ? 'w-full h-full object-cover pointer-events-none'
                        : 'pointer-events-none'
                    }
                    style={(() => {
                      if (!cropImgSize.w || !cropImgSize.h) {
                        return undefined;
                      }
                      const baseScale = Math.max(
                        PREVIEW_SIZE / cropImgSize.w,
                        PREVIEW_SIZE / cropImgSize.h
                      );
                      const displayW = cropImgSize.w * baseScale * cropZoom;
                      const displayH = cropImgSize.h * baseScale * cropZoom;
                      const left =
                        (PREVIEW_SIZE - displayW) / 2 + cropOffset.x;
                      const top =
                        (PREVIEW_SIZE - displayH) / 2 + cropOffset.y;
                      return {
                        position: 'absolute',
                        left,
                        top,
                        width: displayW,
                        height: displayH,
                        maxWidth: 'none',
                      };
                    })()}
                  />
                )}
                {/* Panduan Lingkaran */}
                <div className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.55)]" />
              </div>
            </div>

            {cropError && (
              <p className="text-[11px] text-rose-600 text-center font-medium">
                {cropError}
              </p>
            )}

            {/* Slider Zoom */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <ZoomIn className="w-3.5 h-3.5 text-emerald-600" />
                  {isId ? 'Perbesar' : 'Zoom'}
                </span>
                <span>{cropZoom.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={cropZoom}
                disabled={uploadingAvatar}
                onChange={(e) => handleZoomChange(parseFloat(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
            </div>

            {/* Tombol Aksi */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={closeCropModal}
                className="py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition cursor-pointer disabled:opacity-60"
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={uploadingAvatar || !cropImgSize.w}
                onClick={handleApplyAvatarCrop}
                className="py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
              >
                {uploadingAvatar ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{isId ? 'Menyimpan...' : 'Saving...'}</span>
                  </>
                ) : (
                  <span>{isId ? 'Simpan Foto' : 'Apply Photo'}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal Konfirmasi Hapus Akun Permanen */}
      {showDeleteAccountModal && (
        <div
          onClick={
            deletingAccount
              ? undefined
              : () => setShowDeleteAccountModal(false)
          }
          className="fixed inset-0 bg-slate-950/75 backdrop-blur-xs z-[1210] flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleDeleteAccount}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-rose-200 space-y-3.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="font-extrabold text-sm">
                  {isId ? 'Konfirmasi Hapus Akun' : 'Confirm Account Deletion'}
                </h3>
              </div>
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setShowDeleteAccountModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {isId
                ? `Seluruh data profil, verifikasi, dan file QR/avatar Anda akan dihapus permanen. Ketik ${requiredConfirmWord} di bawah untuk melanjutkan:`
                : `All your profile data, verifications, and uploaded QR/avatar files will be permanently deleted. Type ${requiredConfirmWord} below to continue:`}
            </p>

            {deleteError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {deleteError}
              </div>
            )}

            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              disabled={deletingAccount}
              placeholder={requiredConfirmWord}
              autoFocus
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold uppercase focus:outline-none focus:border-rose-500"
            />

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={deletingAccount}
                onClick={() => setShowDeleteAccountModal(false)}
                className="py-2 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer disabled:opacity-60"
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={
                  deletingAccount ||
                  deleteConfirmText.trim().toUpperCase() !== requiredConfirmWord
                }
                className="py-2 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {deletingAccount ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{isId ? 'Menghapus...' : 'Deleting...'}</span>
                  </>
                ) : (
                  <span>
                    {isId ? 'Hapus Permanen' : 'Delete Forever'}
                  </span>
                )}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
