import { useState, useEffect, useCallback } from 'react';
import {
  X,
  Lock,
  CheckCircle,
  EyeOff,
  Trash2,
  Edit3,
  Save,
  Loader2,
  ShieldCheck,
  MapPin,
} from 'lucide-react';
import { HALAL_STATUS_CONFIG, UI_TEXT } from '../data/restaurants';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import ConfirmDialog from './ConfirmDialog';
import { findPossibleDuplicates } from '../utils/duplicateCheck';
import { getSafeExternalUrl } from '../utils/urlSafety';

export default function AdminModerationModal({
  isOpen,
  onClose,
  lang,
  currentUser,
  onDataChanged,
  onFocusSpot,
  onSpotUpdated,
  onSpotDeleted,
}) {
  const isId = lang === 'id';
  const t = UI_TEXT[lang];

  const [adminAccess, setAdminAccess] = useState('checking');

  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'published' | 'reports'
  const [reportFilter, setReportFilter] = useState('pending'); // 'pending' | 'resolved' | 'dismissed'
  const [rows, setRows] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [pendingReportDelete, setPendingReportDelete] = useState(null);
  const [quickEditReport, setQuickEditReport] = useState(null);

  // State inline edit promo & status kehalalan
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    halal_status: 'certified',
    certifier: '',
    opening_hours: '',
  });

  useEffect(() => {
    let cancelled = false;

    const verifyAdmin = async () => {
      if (!isOpen) return;

      setAdminAccess('checking');

      if (!isSupabaseConfigured || !currentUser?.id) {
        setAdminAccess('denied');
        return;
      }

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('role')
          .eq('id', currentUser.id)
          .maybeSingle();

        if (cancelled) return;

        if (error || data?.role !== 'admin') {
          setAdminAccess('denied');
          return;
        }

        setAdminAccess('allowed');
      } catch (error) {
        console.error('Admin verification failed:', error);

        if (!cancelled) {
          setAdminAccess('denied');
        }
      }
    };

    verifyAdmin();

    return () => {
      cancelled = true;
    };
  }, [isOpen, currentUser?.id]);

  const fetchAllSpots = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    try {
      const PAGE_SIZE = 1000;
      let allRows = [];
      let from = 0;

      while (true) {
        const { data: batch, error: batchError } = await supabase
          .from('restaurants')
          .select('*')
          .order('created_at', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

        if (batchError) throw batchError;
        if (!batch || batch.length === 0) break;

        allRows = allRows.concat(batch);
        if (batch.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }

      setRows(allRows);
    } catch (err) {
      console.warn('Admin fetchAllSpots failed:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchReports = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data, error } = await supabase
      .from('spot_reports')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setReports(data);
    }
  }, []);

  useEffect(() => {
    if (!isOpen || adminAccess !== 'allowed') return;
    const id = setTimeout(() => {
      fetchAllSpots();
      fetchReports();
    }, 0);
    return () => clearTimeout(id);
  }, [isOpen, adminAccess, fetchAllSpots, fetchReports]);

  if (!isOpen) return null;

  const handleToggleApproval = async (row, targetStatus) => {
    if (!isSupabaseConfigured) return;
    setActionLoadingId(row.id);

    const { error } = await supabase
      .from('restaurants')
      .update({ is_approved: targetStatus })
      .eq('id', row.id);

    if (!error) {
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id ? { ...item, is_approved: targetStatus } : item
        )
      );
      onDataChanged();
    }
    setActionLoadingId(null);
  };

  const handleDelete = async (id) => {
    if (!isSupabaseConfigured) return;

    setActionLoadingId(id);
    const { error } = await supabase.from('restaurants').delete().eq('id', id);

    if (!error) {
      setRows((prev) => prev.filter((item) => item.id !== id));
      onDataChanged();
    }
    setActionLoadingId(null);
  };

  const markReportStatus = async (reportId, nextStatus) => {
    const reviewedAt = new Date().toISOString();
    const reviewedBy = currentUser?.id || null;
    const { error } = await supabase
      .from('spot_reports')
      .update({
        status: nextStatus,
        reviewed_by: reviewedBy,
        reviewed_at: reviewedAt,
      })
      .eq('id', reportId);

    if (!error) {
      setReports((prev) =>
        prev.map((item) =>
          item.id === reportId
            ? {
                ...item,
                status: nextStatus,
                reviewed_by: reviewedBy,
                reviewed_at: reviewedAt,
              }
            : item
        )
      );
    }
    return !error;
  };

  const handleDismissReport = async (id) => {
    if (!isSupabaseConfigured) return;
    setActionLoadingId(id);
    await markReportStatus(id, 'dismissed');
    setActionLoadingId(null);
  };

  const handleApproveAndApplyReport = async (rep, spotRow) => {
    if (!isSupabaseConfigured) return;

    const isDeleteAction =
      rep.report_type === 'permanently_closed' ||
      rep.report_type === 'duplicate' ||
      (rep.report_type === 'halal_status_changed' &&
        rep.suggested_value === 'not_halal');

    if (isDeleteAction) {
      setPendingReportDelete({ rep, spotRow });
      return;
    }

    if (
      rep.report_type === 'halal_status_changed' &&
      HALAL_STATUS_CONFIG[rep.suggested_value]
    ) {
      setActionLoadingId(rep.id);
      const { error } = await supabase
        .from('restaurants')
        .update({ halal_status: rep.suggested_value })
        .eq('id', rep.restaurant_id);

      if (!error) {
        setRows((prev) =>
          prev.map((item) =>
            String(item.id) === String(rep.restaurant_id)
              ? { ...item, halal_status: rep.suggested_value }
              : item
          )
        );
        onSpotUpdated?.(rep.restaurant_id, {
          halalStatus: rep.suggested_value,
        });
        await markReportStatus(rep.id, 'resolved');
      }
      setActionLoadingId(null);
      return;
    }

    // wrong_info / wrong_location / other / claim -> buka quick edit jika ada spotRow
    if (
      (rep.report_type === 'wrong_info' ||
        rep.report_type === 'wrong_location') &&
      spotRow
    ) {
      setQuickEditReport({
        reportId: rep.id,
        restaurantId: rep.restaurant_id,
        opening_hours: spotRow.opening_hours || '11:00 - 21:00',
        address: spotRow.address || '',
        lat: spotRow.lat ?? '',
        lng: spotRow.lng ?? '',
      });
      return;
    }

    setActionLoadingId(rep.id);
    await markReportStatus(rep.id, 'resolved');
    setActionLoadingId(null);
  };

  const handleSaveQuickEditReport = async () => {
    if (!quickEditReport || !isSupabaseConfigured) return;
    setActionLoadingId(quickEditReport.reportId);

    const parsedLat = Number(quickEditReport.lat);
    const parsedLng = Number(quickEditReport.lng);
    const payload = {
      opening_hours: quickEditReport.opening_hours.trim(),
      address: quickEditReport.address.trim(),
      ...(Number.isFinite(parsedLat) && Number.isFinite(parsedLng)
        ? { lat: parsedLat, lng: parsedLng }
        : {}),
    };

    const { error } = await supabase
      .from('restaurants')
      .update(payload)
      .eq('id', quickEditReport.restaurantId);

    if (!error) {
      setRows((prev) =>
        prev.map((item) =>
          String(item.id) === String(quickEditReport.restaurantId)
            ? { ...item, ...payload }
            : item
        )
      );
      onSpotUpdated?.(quickEditReport.restaurantId, {
        openingHours: payload.opening_hours,
        address: payload.address,
        ...(payload.lat != null ? { lat: payload.lat, lng: payload.lng } : {}),
      });
      await markReportStatus(quickEditReport.reportId, 'resolved');
      setQuickEditReport(null);
    }
    setActionLoadingId(null);
  };

  const handleDeleteAbusiveReview = async (rep) => {
    if (!isSupabaseConfigured || !rep?.suggested_value) return;
    setActionLoadingId(rep.id);
    const { error } = await supabase
      .from('reviews')
      .delete()
      .eq('id', rep.suggested_value);
    if (!error) {
      await markReportStatus(rep.id, 'resolved');
    }
    setActionLoadingId(null);
  };

  const handleDeleteReport = async (id) => {
    if (!isSupabaseConfigured) return;
    setActionLoadingId(id);
    const { error } = await supabase.from('spot_reports').delete().eq('id', id);
    if (!error) {
      setReports((prev) => prev.filter((item) => item.id !== id));
    }
    setActionLoadingId(null);
  };

  const startEditing = (row) => {
    setEditingId(row.id);
    setEditForm({
      halal_status: row.halal_status || 'certified',
      certifier: row.certifier || '',
      opening_hours: row.opening_hours || '11:00 - 21:00',
    });
  };

  const handleSaveEdit = async (id) => {
    if (!isSupabaseConfigured) return;
    setActionLoadingId(id);

    const payload = {
      halal_status: editForm.halal_status,
      certifier: editForm.certifier.trim(),
      opening_hours: editForm.opening_hours.trim(),
    };

    const { error } = await supabase
      .from('restaurants')
      .update(payload)
      .eq('id', id);

    if (!error) {
      setRows((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...payload } : item))
      );
      setEditingId(null);
      onDataChanged();
    }
    setActionLoadingId(null);
  };

  const pendingRows = rows.filter((r) => !r.is_approved);
  const publishedRows = rows.filter((r) => r.is_approved);
  const displayedRows = activeTab === 'pending' ? pendingRows : publishedRows;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[1150] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88dvh]"
      >
        {/* Header Ringkas */}
        <div className="px-4 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-sm sm:text-base text-slate-900 truncate">
                {t.adminTitle}
              </h2>
              <p className="text-[11px] text-slate-500 truncate">
                {t.adminSubtitle}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* GERBANG AKSES ADMIN BERBASIS ROLE */}
        {adminAccess !== 'allowed' ? (
          <div className="p-8 max-w-sm mx-auto w-full text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
              {adminAccess === 'checking' ? (
                <Loader2 className="w-6 h-6 animate-spin" />
              ) : (
                <Lock className="w-6 h-6" />
              )}
            </div>

            <div>
              <h3 className="font-bold text-slate-800">
                {adminAccess === 'checking'
                  ? isId
                    ? 'Memeriksa akses admin...'
                    : 'Checking admin access...'
                  : isId
                    ? 'Akses Ditolak'
                    : 'Access Denied'}
              </h3>

              <p className="text-xs text-slate-500 mt-2">
                {adminAccess === 'checking'
                  ? isId
                    ? 'Mohon tunggu sebentar.'
                    : 'Please wait a moment.'
                  : isId
                    ? 'Panel ini hanya dapat diakses oleh akun administrator.'
                    : 'This panel is restricted to administrator accounts.'}
              </p>
            </div>

            {adminAccess === 'denied' && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
              >
                {isId ? 'Tutup' : 'Close'}
              </button>
            )}
          </div>
        ) : (
          /* ISI PANEL MODERASI */
          <div className="flex flex-col flex-1 overflow-hidden">
            {/* Tab Navigasi Satu Baris Rapi di HP */}
            <div className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 px-2 pt-1.5 shrink-0">
              <button
                onClick={() => setActiveTab('pending')}
                className={`pb-2.5 pt-1.5 px-1 text-[11px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  activeTab === 'pending'
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <span>Pending</span>
                <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px]">
                  {pendingRows.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('published')}
                className={`pb-2.5 pt-1.5 px-1 text-[11px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  activeTab === 'published'
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <span>Published</span>
                <span className="px-1.5 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px]">
                  {publishedRows.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('reports')}
                className={`pb-2.5 pt-1.5 px-1 text-[11px] sm:text-xs font-bold border-b-2 flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  activeTab === 'reports'
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-700'
                }`}
              >
                <span>{isId ? 'Laporan' : 'Reports'}</span>
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px]">
                  {
                    reports.filter(
                      (r) => r.status === 'pending' || r.status === 'open'
                    ).length
                  }
                </span>
              </button>
            </div>

            {/* Daftar Data dari Supabase */}
            <div className="p-4 sm:p-5 overflow-y-auto space-y-3 text-xs flex-1">
              {!isSupabaseConfigured ? (
                <p className="text-center text-slate-500 py-8">
                  Supabase .env is not configured yet.
                </p>
              ) : loading ? (
                <div className="py-10 flex justify-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
              ) : activeTab === 'reports' ? (
                (() => {
                  const filteredReports = reports.filter((r) => {
                    if (reportFilter === 'pending') {
                      return r.status === 'pending' || r.status === 'open';
                    }
                    return r.status === reportFilter;
                  });

                  const getCategoryLabel = (type) => {
                    const labels = {
                      permanently_closed: isId
                        ? 'Tutup Permanen'
                        : 'Permanently Closed',
                      halal_status_changed: isId
                        ? 'Status Halal Berubah'
                        : 'Halal Status Changed',
                      wrong_info: isId ? 'Info Salah' : 'Wrong Info',
                      wrong_location: isId
                        ? 'Lokasi Meleset'
                        : 'Wrong Location',
                      duplicate: isId ? 'Duplikat' : 'Duplicate',
                      claim: isId ? 'Klaim Usaha' : 'Merchant Claim',
                      review_abuse: isId
                        ? 'Penyalahgunaan Ulasan'
                        : 'Review Abuse',
                      other: isId ? 'Lainnya' : 'Other',
                    };
                    return labels[type] || type || 'Report';
                  };

                  return (
                    <div className="space-y-3">
                      {/* Filter Status Laporan */}
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[
                          {
                            id: 'pending',
                            label: isId ? 'Menunggu' : 'Pending',
                          },
                          {
                            id: 'resolved',
                            label: isId ? 'Selesai' : 'Resolved',
                          },
                          {
                            id: 'dismissed',
                            label: isId ? 'Ditolak' : 'Dismissed',
                          },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setReportFilter(f.id)}
                            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                              reportFilter === f.id
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      {filteredReports.length === 0 ? (
                        <p className="text-center text-slate-500 py-10 bg-slate-50 rounded-xl border border-slate-200">
                          {t.noReportsYet}
                        </p>
                      ) : (
                        filteredReports.map((rep) => {
                          const spotRow = rows.find(
                            (s) => String(s.id) === String(rep.restaurant_id)
                          );
                          const isPendingRep =
                            rep.status === 'pending' || rep.status === 'open';
                          const isBusyRep = actionLoadingId === rep.id;
                          const cityCountry = [
                            rep.spot_city || spotRow?.city,
                            rep.spot_country || spotRow?.country,
                          ]
                            .filter(Boolean)
                            .join(', ');

                          const currentValueSummary =
                            rep.report_type === 'halal_status_changed'
                              ? HALAL_STATUS_CONFIG[spotRow?.halal_status]
                                  ?.label[lang] || spotRow?.halal_status
                              : rep.report_type === 'wrong_info'
                              ? [spotRow?.opening_hours, spotRow?.address]
                                  .filter(Boolean)
                                  .join(' • ')
                              : rep.report_type === 'wrong_location' &&
                                spotRow?.lat != null
                              ? `${spotRow.lat}, ${spotRow.lng}`
                              : null;

                          return (
                            <div
                              key={rep.id}
                              className="p-4 rounded-xl border border-slate-200 bg-white space-y-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="space-y-0.5 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase border ${
                                        rep.report_type === 'claim'
                                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                                          : rep.report_type === 'review_abuse'
                                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                                          : 'bg-amber-50 text-amber-700 border-amber-200'
                                      }`}
                                    >
                                      {getCategoryLabel(rep.report_type)}
                                    </span>
                                    <span className="font-bold text-sm text-slate-900">
                                      {rep.restaurant_name}
                                    </span>
                                  </div>
                                  {cityCountry && (
                                    <p className="text-[11px] text-slate-500">
                                      {cityCountry}
                                    </p>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {onFocusSpot && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onFocusSpot(
                                          spotRow || {
                                            id: rep.restaurant_id,
                                            name: rep.restaurant_name,
                                            city: rep.spot_city || '',
                                            country: rep.spot_country || '',
                                          }
                                        );
                                      }}
                                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      title={
                                        isId ? 'Fokus di Peta' : 'Focus on Map'
                                      }
                                    >
                                      <MapPin className="w-3 h-3" />
                                      <span>{isId ? 'Peta' : 'Map'}</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={isBusyRep}
                                    onClick={() => handleDeleteReport(rep.id)}
                                    className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {(currentValueSummary || rep.suggested_value) && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-2.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]">
                                  {currentValueSummary && (
                                    <div>
                                      <span className="block text-[10px] font-bold text-slate-400 uppercase">
                                        {isId ? 'Nilai Saat Ini' : 'Current'}
                                      </span>
                                      <span className="text-slate-700 font-medium">
                                        {currentValueSummary}
                                      </span>
                                    </div>
                                  )}
                                  {rep.suggested_value && (
                                    <div>
                                      <span className="block text-[10px] font-bold text-emerald-600 uppercase">
                                        {isId ? 'Usulan' : 'Suggested'}
                                      </span>
                                      <span className="text-emerald-800 font-bold">
                                        {HALAL_STATUS_CONFIG[
                                          rep.suggested_value
                                        ]?.label[lang] || rep.suggested_value}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              )}

                              {rep.message && (
                                <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                  {rep.message}
                                </p>
                              )}

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <p className="text-[11px] text-slate-500">
                                  {isId ? 'Pelapor:' : 'From:'}{' '}
                                  <strong className="text-slate-700">
                                    {rep.contact_name}
                                  </strong>{' '}
                                  ({rep.contact_info})
                                </p>

                                {isPendingRep ? (
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {rep.report_type === 'review_abuse' &&
                                      rep.suggested_value && (
                                        <button
                                          type="button"
                                          disabled={isBusyRep}
                                          onClick={() =>
                                            handleDeleteAbusiveReview(rep)
                                          }
                                          className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                                        >
                                          {isId
                                            ? 'Hapus Ulasan'
                                            : 'Delete Review'}
                                        </button>
                                      )}
                                    <button
                                      type="button"
                                      disabled={isBusyRep}
                                      onClick={() =>
                                        handleApproveAndApplyReport(
                                          rep,
                                          spotRow
                                        )
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                                    >
                                      {rep.report_type === 'review_abuse'
                                        ? isId
                                          ? 'Tandai Selesai'
                                          : 'Mark Resolved'
                                        : isId
                                        ? 'Approve & Terapkan'
                                        : 'Approve & Apply'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusyRep}
                                      onClick={() =>
                                        handleDismissReport(rep.id)
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer disabled:opacity-60"
                                    >
                                      {isId ? 'Tolak' : 'Dismiss'}
                                    </button>
                                  </div>
                                ) : (
                                  <span
                                    className={`px-2.5 py-1 rounded-lg font-semibold ${
                                      rep.status === 'resolved'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {rep.status === 'resolved'
                                      ? isId
                                        ? 'Selesai'
                                        : 'Resolved'
                                      : isId
                                      ? 'Ditolak'
                                      : 'Dismissed'}
                                  </span>
                                )}
                              </div>

                              {quickEditReport?.reportId === rep.id && (
                                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    <input
                                      type="text"
                                      value={quickEditReport.opening_hours}
                                      onChange={(e) =>
                                        setQuickEditReport({
                                          ...quickEditReport,
                                          opening_hours: e.target.value,
                                        })
                                      }
                                      placeholder="Opening hours"
                                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                                    />
                                    <input
                                      type="text"
                                      value={quickEditReport.address}
                                      onChange={(e) =>
                                        setQuickEditReport({
                                          ...quickEditReport,
                                          address: e.target.value,
                                        })
                                      }
                                      placeholder="Address"
                                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                                    />
                                  </div>
                                  <div className="grid grid-cols-2 gap-2">
                                    <input
                                      type="text"
                                      value={quickEditReport.lat}
                                      onChange={(e) =>
                                        setQuickEditReport({
                                          ...quickEditReport,
                                          lat: e.target.value,
                                        })
                                      }
                                      placeholder="Lat"
                                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                                    />
                                    <input
                                      type="text"
                                      value={quickEditReport.lng}
                                      onChange={(e) =>
                                        setQuickEditReport({
                                          ...quickEditReport,
                                          lng: e.target.value,
                                        })
                                      }
                                      placeholder="Lng"
                                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                                    />
                                  </div>
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setQuickEditReport(null)}
                                      className="px-3 py-1 rounded-lg border border-slate-300 bg-white text-slate-600 cursor-pointer"
                                    >
                                      {isId ? 'Batal' : 'Cancel'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusyRep}
                                      onClick={handleSaveQuickEditReport}
                                      className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                                    >
                                      {isId ? 'Simpan & Selesai' : 'Save & Resolve'}
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  );
                })()
              ) : displayedRows.length === 0 ? (
                <p className="text-center text-slate-500 py-10 bg-slate-50 rounded-xl border border-slate-200">
                  {t.noPendingSpots}
                </p>
              ) : (
                displayedRows.map((row) => {
                  const statusCfg =
                    HALAL_STATUS_CONFIG[row.halal_status] ||
                    HALAL_STATUS_CONFIG.certified;
                  const isBusy = actionLoadingId === row.id;
                  const duplicates = !row.is_approved
                    ? findPossibleDuplicates(row, rows)
                    : [];

                  return (
                    <div
                      key={row.id}
                      className="p-4 rounded-xl border border-slate-200 bg-white space-y-3"
                    >
                      {duplicates.length > 0 && (
                        <div className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800 font-semibold">
                          ⚠️ Potensi duplikat dengan: {duplicates[0].spot.name} (
                          {duplicates[0].spot.is_approved
                            ? 'Sudah Tayang'
                            : 'Sama-sama Pending'}
                          {Number.isFinite(duplicates[0].distance)
                            ? `, jarak ${duplicates[0].distance}m`
                            : ''}
                          )
                        </div>
                      )}
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${statusCfg.badgeBg}`}
                            >
                              {statusCfg.label[lang]}
                            </span>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-600 uppercase">
                              {row.submitted_by_role || 'traveler'}
                            </span>
                          </div>
                          <h3 className="font-bold text-sm text-slate-900 mt-1">
                            {row.name}
                          </h3>
                          <p className="text-slate-500 flex items-center gap-1 mt-0.5">
                            <MapPin className="w-3.5 h-3.5 shrink-0" />
                            {row.area}, {row.city}, {row.country} — {row.address}
                          </p>
                        </div>

                        {/* Tombol Aksi Admin */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!row.is_approved ? (
                            <button
                              disabled={isBusy}
                              onClick={() => handleToggleApproval(row, true)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              {t.approveBtn}
                            </button>
                          ) : (
                            <button
                              disabled={isBusy}
                              onClick={() => handleToggleApproval(row, false)}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <EyeOff className="w-3.5 h-3.5" />
                              {t.hideBtn}
                            </button>
                          )}

                          <button
                            onClick={() =>
                              editingId === row.id
                                ? setEditingId(null)
                                : startEditing(row)
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            {t.editPromoBtn}
                          </button>

                          <button
                            disabled={isBusy}
                            onClick={() =>
                              setDeleteTarget({ id: row.id, name: row.name })
                            }
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"
                            title={t.deleteBtn}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Info Verifikasi & Foto Bukti */}
                      <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-lg border border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-800">
                            {row.certifier}:
                          </span>{' '}
                          {row.verification_note_en}
                        </div>
                        {getSafeExternalUrl(row.certificate_url) && (
                          <a
                            href={getSafeExternalUrl(row.certificate_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 font-semibold underline shrink-0"
                          >
                            View Uploaded Proof ↗
                          </a>
                        )}
                      </div>

                      {/* Form Inline Edit Status & Promo */}
                      {editingId === row.id && (
                        <div className="p-3.5 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Halal Status
                              </label>
                              <select
                                value={editForm.halal_status}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    halal_status: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                              >
                                {Object.entries(HALAL_STATUS_CONFIG).map(
                                  ([k, cfg]) => (
                                    <option key={k} value={k}>
                                      {cfg.label[lang]}
                                    </option>
                                  )
                                )}
                              </select>
                            </div>
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Certifier
                              </label>
                              <input
                                value={editForm.certifier}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    certifier: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                              />
                            </div>
                            <div>
                              <label className="block font-semibold text-slate-700 mb-1">
                                Opening Hours
                              </label>
                              <input
                                value={editForm.opening_hours}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    opening_hours: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                              />
                            </div>
                          </div>

                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSaveEdit(row.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5" />
                              Save Changes
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={lang === 'id' ? 'Hapus Restoran?' : 'Delete Restaurant?'}
        message={
          lang === 'id'
            ? `Yakin ingin menghapus "${deleteTarget?.name}" secara permanen?`
            : `Are you sure you want to permanently delete "${deleteTarget?.name}"?`
        }
        confirmText={lang === 'id' ? 'Ya, Hapus' : 'Delete'}
        cancelText={lang === 'id' ? 'Batal' : 'Cancel'}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (deleteTarget) {
            await handleDelete(deleteTarget.id);
            setDeleteTarget(null);
          }
        }}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingReportDelete)}
        title={
          isId
            ? 'Hapus Spot & Selesaikan Laporan?'
            : 'Delete Spot & Resolve Report?'
        }
        message={
          isId
            ? `Spot "${pendingReportDelete?.rep?.restaurant_name}" akan dihapus permanen dari peta dan laporan ditandai selesai.`
            : `"${pendingReportDelete?.rep?.restaurant_name}" will be permanently removed from the map and this report marked resolved.`
        }
        confirmText={isId ? 'Ya, Hapus Spot' : 'Delete Spot'}
        cancelText={isId ? 'Batal' : 'Cancel'}
        onCancel={() => setPendingReportDelete(null)}
        onConfirm={async () => {
          if (!pendingReportDelete) return;
          const { rep } = pendingReportDelete;
          setActionLoadingId(rep.id);
          const { error } = await supabase
            .from('restaurants')
            .delete()
            .eq('id', rep.restaurant_id);
          if (!error) {
            setRows((prev) =>
              prev.filter(
                (item) => String(item.id) !== String(rep.restaurant_id)
              )
            );
            onSpotDeleted?.(rep.restaurant_id);
            await markReportStatus(rep.id, 'resolved');
          }
          setActionLoadingId(null);
          setPendingReportDelete(null);
        }}
      />
    </div>
  );
}
