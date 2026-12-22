import { useState, useEffect } from 'react';
import { Heart, QrCode, Download, Award, ExternalLink, Loader2 } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getSafeExternalUrl } from '../utils/urlSafety';

export default function ContributorTipCard({ userId, lang }) {
  const isId = lang === 'id';
  const [contributor, setContributor] = useState(null);
  const [isTipOpen, setIsTipOpen] = useState(false);
  const [activeMethodIdx, setActiveMethodIdx] = useState(0);
  const [signedQrUrls, setSignedQrUrls] = useState({});
  const [loadingQr, setLoadingQr] = useState(false);

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return;

    let active = true;
    supabase
      .rpc('get_contributor_tip_info', { target_user_id: userId })
      .then(({ data: rawData, error }) => {
        const data = Array.isArray(rawData) ? rawData[0] : rawData;
        if (!active || error || !data) return;
        const isEligibleRole =
          data.role === 'contributor' || data.role === 'admin';

        const rawMethods = Array.isArray(data.tip_methods)
          ? data.tip_methods
          : [];
        const validMethods = rawMethods
          .filter((m) => m && (m.link || m.qr_url || m.qr_path))
          .map((m, idx) => ({
            id: m.id || `m-${idx}`,
            label: m.label || 'Tip',
            link: m.link || '',
            qr_url:
              typeof m.qr_url === 'string' && m.qr_url.startsWith('http')
                ? m.qr_url
                : '',
            qr_path: m.qr_path || '',
          }));

        if (validMethods.length === 0 && (data.tip_qr_url || data.tip_link)) {
          const isHttpQr =
            typeof data.tip_qr_url === 'string' &&
            data.tip_qr_url.startsWith('http');
          validMethods.push({
            id: 'legacy',
            label: data.tip_method_label || 'QRIS / E-Wallet',
            link: data.tip_link || '',
            qr_url: isHttpQr ? data.tip_qr_url : '',
            qr_path: !isHttpQr ? data.tip_qr_url || '' : '',
          });
        }

        if (isEligibleRole && validMethods.length > 0) {
          setContributor({ ...data, methods: validMethods });
          setActiveMethodIdx(0);
        }
      });

    return () => {
      active = false;
    };
  }, [userId]);

  const methodsList = contributor?.methods || [];
  const currentMethod = methodsList[activeMethodIdx] || methodsList[0] || {};
  const activeQrPath = currentMethod.qr_path || '';

  useEffect(() => {
    if (!isTipOpen || !contributor?.id || !activeQrPath || signedQrUrls[activeQrPath]) {
      return;
    }
    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setLoadingQr(true);
      supabase.functions
        .invoke('get-tip-qr-url', {
          body: { contributor_id: contributor.id, qr_path: activeQrPath },
        })
        .then(({ data, error }) => {
          if (!active) return;
          if (!error && data?.signedUrl) {
            setSignedQrUrls((prev) => ({ ...prev, [activeQrPath]: data.signedUrl }));
          }
        })
        .finally(() => {
          if (active) setLoadingQr(false);
        });
    }, 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isTipOpen, contributor?.id, activeQrPath, signedQrUrls]);

  if (!contributor) return null;

  const methods = contributor.methods || [];
  const activeMethod = methods[activeMethodIdx] || methods[0] || {};
  const resolvedQrUrl =
    (activeMethod.qr_path && signedQrUrls[activeMethod.qr_path]) ||
    activeMethod.qr_url ||
    '';

  const handleDownloadQr = async () => {
    if (!resolvedQrUrl) return;
    try {
      const res = await fetch(resolvedQrUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `halal-finder-tip-${contributor.full_name || 'contributor'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      const safeQrUrl = getSafeExternalUrl(resolvedQrUrl);
      if (safeQrUrl) window.open(safeQrUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <>
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-50 to-emerald-50 border border-amber-200/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {contributor.avatar_url ? (
            <img
              src={contributor.avatar_url}
              alt={contributor.full_name}
              className="w-9 h-9 rounded-full object-cover border border-amber-300 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center uppercase shrink-0">
              {(contributor.full_name || 'C').charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-1 text-[11px] font-bold text-amber-800">
              <Award className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span>
                {isId ? 'Kontributor Terverifikasi' : 'Verified Contributor'}
              </span>
            </div>
            <p className="text-xs font-extrabold text-slate-900 truncate">
              {contributor.full_name || 'Community Contributor'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsTipOpen(true)}
          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs shrink-0 transition cursor-pointer"
        >
          <Heart className="w-3.5 h-3.5 fill-white" />
          <span>{isId ? 'Terima Kasih' : 'Say Thanks'}</span>
        </button>
      </div>

      {isTipOpen && (
        <div
          onClick={() => setIsTipOpen(false)}
          className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[1250] flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-center pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          >
            <div className="space-y-1">
              {methods.length > 1 ? (
                <div className="flex items-center justify-center gap-1.5 flex-wrap pb-1">
                  {methods.map((method, idx) => (
                    <button
                      key={method.id}
                      type="button"
                      onClick={() => setActiveMethodIdx(idx)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                        idx === activeMethodIdx
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:border-emerald-400'
                      }`}
                    >
                      {method.label}
                    </button>
                  ))}
                </div>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <QrCode className="w-3 h-3" />
                  {activeMethod.label || 'QRIS / E-Wallet'}
                </span>
              )}
              <h3 className="font-extrabold text-base text-slate-900 pt-1">
                {isId
                  ? `Apresiasi untuk ${contributor.full_name}`
                  : `Support ${contributor.full_name}`}
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                {contributor.tip_message ||
                  (isId
                    ? 'Terbantu dengan lokasi halal ini? Kamu bisa mengirim traktiran sukarela langsung ke kontributor.'
                    : 'Found this halal spot helpful? Send a voluntary tip directly to the contributor.')}
              </p>
            </div>

            {(resolvedQrUrl || (activeMethod.qr_path && loadingQr)) && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 inline-block">
                {resolvedQrUrl ? (
                  <img
                    src={resolvedQrUrl}
                    alt={`${activeMethod.label || 'Tip'} QR Code`}
                    loading="lazy"
                    decoding="async"
                    className="w-52 h-52 object-contain mx-auto rounded-xl bg-white p-1.5"
                  />
                ) : (
                  <div className="w-52 h-52 flex items-center justify-center rounded-xl bg-white">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              {resolvedQrUrl && (
                <button
                  type="button"
                  onClick={handleDownloadQr}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isId
                      ? 'Simpan Gambar QR ke Galeri'
                      : 'Save QR Image to Gallery'}
                  </span>
                </button>
              )}

              {getSafeExternalUrl(activeMethod.link) && (
                <a
                  href={getSafeExternalUrl(activeMethod.link)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  <span>
                    {isId
                      ? `Buka ${activeMethod.label || 'Link Apresiasi'}`
                      : `Open ${activeMethod.label || 'Tip Link'}`}
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <button
                type="button"
                onClick={() => setIsTipOpen(false)}
                className="w-full py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 transition cursor-pointer"
              >
                {isId ? 'Tutup' : 'Close'}
              </button>
            </div>

            <p className="text-[10px] text-slate-400">
              {isId
                ? '100% sukarela dan langsung diterima kontributor tanpa potongan platform.'
                : '100% voluntary and sent directly to the contributor with zero platform fee.'}
            </p>
          </div>
        </div>
      )}
    </>
  );
}
