import { useState } from 'react';
import {
  X,
  Store,
  AlertTriangle,
  Send,
  Loader2,
  CheckCircle2,
} from 'lucide-react';
import { UI_TEXT } from '../data/restaurants';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

export default function ClaimReportModal({
  isOpen,
  onClose,
  restaurant,
  lang,
  currentUser,
}) {
  const t = UI_TEXT[lang];

  const [reportType, setReportType] = useState('claim'); // 'claim' | 'report'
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
    setContactName('');
    setContactInfo('');
    setMessage('');
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg('');

    try {
      const payload = {
        user_id: currentUser?.id || null,
        restaurant_id: String(restaurant.id),
        restaurant_name: restaurant.name,
        report_type: reportType,
        contact_name: contactName.trim(),
        contact_info: contactInfo.trim(),
        message: message.trim(),
        status: 'open',
      };

      if (isSupabaseConfigured) {
        const { error } = await supabase.from('spot_reports').insert([payload]);
        if (error) throw error;
      }

      setSubmitted(true);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to send request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={handleResetAndClose}
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900">
              {t.claimModalTitle}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {restaurant.name} • {restaurant.city}
            </p>
          </div>
          <button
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
              onClick={handleResetAndClose}
              className="px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              OK
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
            <p className="text-slate-600">{t.claimModalSubtitle}</p>

            {/* Pilihan Jenis Permintaan */}
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setReportType('claim')}
                className={`py-2 px-2.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  reportType === 'claim'
                    ? 'bg-white text-emerald-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.typeClaim}</span>
              </button>

              <button
                type="button"
                onClick={() => setReportType('report')}
                className={`py-2 px-2.5 rounded-lg font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  reportType === 'report'
                    ? 'bg-white text-amber-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{t.typeReport}</span>
              </button>
            </div>

            {errorMsg && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t.contactNameLabel}
              </label>
              <input
                required
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="e.g. Kenji Takahashi / Sarah"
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
                placeholder="e.g. manager@restaurant.jp or +81-90-XXXX"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {reportType === 'claim'
                  ? t.claimMessageLabel
                  : t.reportMessageLabel}
              </label>
              <textarea
                required
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={
                  reportType === 'claim'
                    ? t.claimMessagePlaceholder
                    : t.reportMessagePlaceholder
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
                Cancel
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
