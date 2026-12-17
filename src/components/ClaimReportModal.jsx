import { useState } from 'react';
import {
  X,
  Store,
  AlertTriangle,
  Send,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { HALAL_STATUS_CONFIG, UI_TEXT } from '../data/restaurants';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const REPORT_CATEGORIES = [
  {
    id: 'permanently_closed',
    labelEn: 'Permanently Closed',
    labelId: 'Tutup Permanen',
  },
  {
    id: 'halal_status_changed',
    labelEn: 'Halal Status Changed',
    labelId: 'Status Halal Berubah',
  },
  {
    id: 'wrong_info',
    labelEn: 'Wrong Hours / Address',
    labelId: 'Jam Buka / Alamat Salah',
  },
  {
    id: 'wrong_location',
    labelEn: 'Wrong Map Pin',
    labelId: 'Pin Lokasi Meleset',
  },
  {
    id: 'duplicate',
    labelEn: 'Duplicate Listing',
    labelId: 'Data Duplikat',
  },
  {
    id: 'other',
    labelEn: 'Other',
    labelId: 'Lainnya',
  },
  {
    id: 'claim',
    labelEn: 'Owner Claim',
    labelId: 'Klaim Pemilik Usaha',
  },
];

export default function ClaimReportModal({
  isOpen,
  onClose,
  restaurant,
  lang,
  currentUser,
}) {
  const isId = lang === 'id';
  const t = UI_TEXT[lang];

  const [reportType, setReportType] = useState('wrong_info');
  const [suggestedValue, setSuggestedValue] = useState('');
  const [contactName, setContactName] = useState(
    () =>
      currentUser?.user_metadata?.full_name ||
      currentUser?.email?.split('@')[0] ||
      ''
  );
  const [contactInfo, setContactInfo] = useState(
    () => currentUser?.email || ''
  );
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen || !restaurant) return null;

  const handleResetAndClose = () => {
    setSubmitted(false);
    setErrorMsg('');
    setSuggestedValue('');
    setMessage('');
    onClose();
  };

  const handleTypeSelect = (nextType) => {
    setReportType(nextType);
    if (nextType === 'halal_status_changed') {
      setSuggestedValue(restaurant.halalStatus || 'certified');
    } else {
      setSuggestedValue('');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    try {
      const payload = {
        restaurant_id: String(restaurant.id),
        restaurant_name: restaurant.name,
        spot_city: restaurant.city || '',
        spot_country: restaurant.country || 'Japan',
        report_type: reportType,
        contact_name: contactName.trim(),
        contact_info: contactInfo.trim(),
        suggested_value: suggestedValue.trim() || null,
        message: message.trim(),
        status: 'pending',
        user_id: currentUser?.id || null,
      };

      if (isSupabaseConfigured) {
        const { error } = await supabase.from('spot_reports').insert([payload]);
        if (error) throw error;
      }

      setSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err.message ||
          (isId
            ? 'Gagal mengirim laporan. Silakan coba lagi.'
            : 'Failed to send report. Please try again.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={handleResetAndClose}
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[1200] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 max-h-[90dvh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {isId ? 'Laporkan / Perbarui Info Spot' : 'Report / Update Spot Info'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {restaurant.name} • {restaurant.city}
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetAndClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {submitted ? (
          <div className="py-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-800 px-4">
              {t.reportSuccess}
            </p>
            <button
              type="button"
              onClick={handleResetAndClose}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              OK
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            {/* Kategori Laporan */}
            <div className="space-y-1.5">
              <label className="block font-bold text-slate-700">
                {isId ? 'Kategori Laporan / Permintaan' : 'Report Category'}
              </label>
              <div className="flex flex-wrap gap-1.5">
                {REPORT_CATEGORIES.map((cat) => {
                  const active = reportType === cat.id;
                  const isClaim = cat.id === 'claim';
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleTypeSelect(cat.id)}
                      className={`px-2.5 py-1.5 rounded-xl font-semibold border inline-flex items-center gap-1 transition cursor-pointer ${
                        active
                          ? isClaim
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {isClaim ? (
                        <Store className="w-3 h-3 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                      )}
                      <span>{isId ? cat.labelId : cat.labelEn}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                {errorMsg}
              </div>
            )}

            {/* Input Dinamis suggested_value */}
            {reportType === 'halal_status_changed' && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isId ? 'Status Halal Baru (Usulan)' : 'Suggested Halal Status'}
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    ...Object.entries(HALAL_STATUS_CONFIG).map(([k, cfg]) => ({
                      id: k,
                      label: cfg.label[lang],
                    })),
                    {
                      id: 'not_halal',
                      label: isId ? 'Tidak Halal (Hapus)' : 'Not Halal (Remove)',
                    },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSuggestedValue(opt.id)}
                      className={`py-1.5 px-2.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
                        suggestedValue === opt.id
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {reportType === 'wrong_info' && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isId
                    ? 'Usulan Jam Buka / Alamat yang Benar'
                    : 'Suggested Correct Hours or Address'}
                </label>
                <input
                  type="text"
                  value={suggestedValue}
                  onChange={(e) => setSuggestedValue(e.target.value)}
                  placeholder={
                    isId
                      ? 'Contoh: 11:00 - 22:00 atau Jl. Baru No. 5'
                      : 'e.g. 11:00 - 22:00 or corrected street address'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
            )}

            {reportType === 'wrong_location' && (
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {isId
                    ? 'Link Google Maps / Koordinat Benar'
                    : 'Correct Google Maps Link or Coordinates'}
                </label>
                <input
                  type="text"
                  value={suggestedValue}
                  onChange={(e) => setSuggestedValue(e.target.value)}
                  placeholder="e.g. 35.6895, 139.6917 or https://maps.app.goo.gl/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.contactNameLabel}
                </label>
                <input
                  required
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="e.g. Ahmad / Sarah"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.contactInfoLabel}
                </label>
                <input
                  required
                  value={contactInfo}
                  onChange={(e) => setContactInfo(e.target.value)}
                  placeholder="email@example.com / WhatsApp"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {reportType === 'claim'
                  ? t.claimMessageLabel
                  : isId
                  ? 'Catatan / Detail Perubahan *'
                  : 'Details / Notes *'}
              </label>
              <textarea
                required
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  reportType === 'claim'
                    ? t.claimMessagePlaceholder
                    : isId
                    ? 'Jelaskan kondisi terbaru di lapangan agar admin mudah memverifikasi...'
                    : 'Describe what changed so our admin team can verify quickly...'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
              />
            </div>

            <div className="pt-1 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-4 py-2 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
              >
                {isId ? 'Batal' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {t.sendingReportBtn}
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    {t.sendReportBtn}
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
