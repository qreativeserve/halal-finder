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
  Tag,
  MapPin,
} from 'lucide-react';
import { HALAL_STATUS_CONFIG, UI_TEXT } from '../data/restaurants';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import ConfirmDialog from './ConfirmDialog';
import { findPossibleDuplicates } from '../utils/duplicateCheck';

const ADMIN_PIN = import.meta.env.VITE_ADMIN_PIN || '202699';

export default function AdminModerationModal({
  isOpen,
  onClose,
  lang,
  onDataChanged,
}) {
  const t = UI_TEXT[lang];

  const [isUnlocked, setIsUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);

  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'published' | 'reports'
  const [rows, setRows] = useState([]);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  // State inline edit promo & status kehalalan
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({
    halal_status: 'certified',
    certifier: '',
    opening_hours: '',
    promo_title_en: '',
    promo_title_id: '',
    promo_code: '',
    promo_valid_until: '',
  });

  const fetchAllSpots = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    setLoading(true);
    const { data, error } = await supabase
      .from('restaurants')
      .select('*')
      .order('created_at', { ascending: false });

    if (!error && data) {
      setRows(data);
    }
    setLoading(false);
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
    if (!isOpen || !isUnlocked) return;
    const id = setTimeout(() => {
      fetchAllSpots();
      fetchReports();
    }, 0);
    return () => clearTimeout(id);
  }, [isOpen, isUnlocked, fetchAllSpots, fetchReports]);

  if (!isOpen) return null;

  const handleUnlock = (e) => {
    e.preventDefault();
    if (pinInput === ADMIN_PIN) {
      setIsUnlocked(true);
      setPinError(false);
      setPinInput('');
    } else {
      setPinError(true);
    }
  };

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

  const handleResolveReport = async (id) => {
    if (!isSupabaseConfigured) return;
    setActionLoadingId(id);
    const { error } = await supabase
      .from('spot_reports')
      .update({ status: 'resolved' })
      .eq('id', id);

    if (!error) {
      setReports((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status: 'resolved' } : item))
      );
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
      promo_title_en: row.promo_title_en || '',
      promo_title_id: row.promo_title_id || '',
      promo_code: row.promo_code || '',
      promo_valid_until: row.promo_valid_until || 'Dec 31, 2026',
    });
  };

  const handleSaveEdit = async (id) => {
    if (!isSupabaseConfigured) return;
    setActionLoadingId(id);

    const hasPromo =
      (editForm.promo_title_en.trim() || editForm.promo_title_id.trim()) &&
      editForm.promo_code.trim();

    const payload = {
      halal_status: editForm.halal_status,
      certifier: editForm.certifier.trim(),
      opening_hours: editForm.opening_hours.trim(),
      promo_title_en: hasPromo
        ? editForm.promo_title_en.trim() || editForm.promo_title_id.trim()
        : null,
      promo_title_id: hasPromo
        ? editForm.promo_title_id.trim() || editForm.promo_title_en.trim()
        : null,
      promo_code: hasPromo ? editForm.promo_code.trim().toUpperCase() : null,
      promo_valid_until: hasPromo ? editForm.promo_valid_until.trim() : null,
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

        {/* LAYAR KUNCI PIN */}
        {!isUnlocked ? (
          <form
            onSubmit={handleUnlock}
            className="p-8 max-w-sm mx-auto w-full text-center space-y-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div>
              <label className="block text-sm font-bold text-slate-800 mb-1">
                {t.adminPinLabel}
              </label>
              <input
                type="password"
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  setPinError(false);
                }}
                placeholder="••••••"
                autoFocus
                className="w-full px-4 py-2.5 text-center tracking-widest text-base font-bold rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
              />
              {pinError && (
                <p className="text-xs text-rose-600 font-medium mt-1.5">
                  {t.adminPinWrong}
                </p>
              )}
            </div>
            <button
              type="submit"
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition cursor-pointer"
            >
              {t.adminUnlockBtn}
            </button>
          </form>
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
                <span>Reports</span>
                <span className="px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px]">
                  {reports.filter((r) => r.status === 'open').length}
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
                reports.length === 0 ? (
                  <p className="text-center text-slate-500 py-10 bg-slate-50 rounded-xl border border-slate-200">
                    {t.noReportsYet}
                  </p>
                ) : (
                  reports.map((rep) => (
                    <div
                      key={rep.id}
                      className="p-4 rounded-xl border border-slate-200 bg-white space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              rep.report_type === 'claim'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {rep.report_type === 'claim'
                              ? 'Merchant Claim'
                              : 'Update Report'}
                          </span>
                          <span className="font-bold text-sm text-slate-900">
                            {rep.restaurant_name}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {rep.status === 'open' ? (
                            <button
                              disabled={actionLoadingId === rep.id}
                              onClick={() => handleResolveReport(rep.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              {t.markResolvedBtn}
                            </button>
                          ) : (
                            <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold">
                              {t.resolvedBadge}
                            </span>
                          )}
                          <button
                            disabled={actionLoadingId === rep.id}
                            onClick={() => handleDeleteReport(rep.id)}
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <p className="text-slate-700 bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                        {rep.message}
                      </p>

                      <p className="text-[11px] text-slate-500">
                        From:{' '}
                        <strong className="text-slate-700">
                          {rep.contact_name}
                        </strong>{' '}
                        ({rep.contact_info})
                      </p>
                    </div>
                  ))
                )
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
                        {row.certificate_url && (
                          <a
                            href={row.certificate_url}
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

                          <div className="pt-1 border-t border-emerald-200/70">
                            <p className="font-bold text-rose-700 flex items-center gap-1 mb-2">
                              <Tag className="w-3.5 h-3.5" />
                              Merchant Promo Settings (Leave blank to remove)
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <input
                                value={editForm.promo_title_en}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    promo_title_en: e.target.value,
                                  })
                                }
                                placeholder="Promo Title (EN)"
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                              />
                              <input
                                value={editForm.promo_title_id}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    promo_title_id: e.target.value,
                                  })
                                }
                                placeholder="Judul Promo (ID)"
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                              />
                              <input
                                value={editForm.promo_code}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    promo_code: e.target.value,
                                  })
                                }
                                placeholder="Promo Code (e.g. RAMEN20)"
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 uppercase"
                              />
                              <input
                                value={editForm.promo_valid_until}
                                onChange={(e) =>
                                  setEditForm({
                                    ...editForm,
                                    promo_valid_until: e.target.value,
                                  })
                                }
                                placeholder="Valid Until (e.g. Dec 31, 2026)"
                                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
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
    </div>
  );
}
