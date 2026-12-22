import { useState, useEffect } from 'react';
import {
  X,
  Trophy,
  Award,
  Heart,
  Utensils,
  Camera,
  Loader2,
  QrCode,
  Download,
  ExternalLink,
  Plus,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { getSafeExternalUrl } from '../utils/urlSafety';

export default function LeaderboardModal({
  isOpen,
  onClose,
  lang = 'id',
  onOpenSubmitSpot,
}) {
  const isId = lang === 'id';
  const [leaders, setLeaders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedTipUser, setSelectedTipUser] = useState(null);
  const [tipMethods, setTipMethods] = useState([]);
  const [activeMethodIdx, setActiveMethodIdx] = useState(0);
  const [signedQrUrls, setSignedQrUrls] = useState({});
  const [loadingQr, setLoadingQr] = useState(false);

  useEffect(() => {
    if (!selectedTipUser?.user_id) return;

    const fallbackMethods =
      selectedTipUser.tip_qr_url || selectedTipUser.tip_link
        ? [
            {
              id: 'legacy',
              label: selectedTipUser.tip_method_label || 'QRIS / E-Wallet',
              link: selectedTipUser.tip_link || '',
              qr_path: selectedTipUser.tip_qr_url || '',
            },
          ]
        : [];

    let active = true;
    const timer = setTimeout(async () => {
      if (!active) return;
      setActiveMethodIdx(0);
      setTipMethods(fallbackMethods);

      if (!isSupabaseConfigured) return;
      try {
        const { data, error } = await supabase.rpc('get_contributor_tip_info', {
          target_user_id: selectedTipUser.user_id,
        });
        if (!active || error) return;
        const info = Array.isArray(data) ? data[0] : data;
        const rawList = Array.isArray(info?.tip_methods)
          ? info.tip_methods
          : [];
        const valid = rawList
          .filter((m) => m && (m.link || m.qr_path || m.qr_url))
          .map((m, idx) => ({
            id: m.id || `m-${idx}`,
            label: m.label || 'Tip',
            link: m.link || '',
            qr_path: m.qr_path || m.qr_url || '',
          }));

        if (valid.length > 0) {
          setTipMethods(valid);
        } else if (info && (info.tip_qr_url || info.tip_link)) {
          setTipMethods([
            {
              id: 'legacy',
              label: info.tip_method_label || 'QRIS / E-Wallet',
              link: info.tip_link || '',
              qr_path: info.tip_qr_url || '',
            },
          ]);
        }
      } catch {
        // Fallback already set
      }
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [selectedTipUser]);

  const activeMethod = tipMethods[activeMethodIdx] || tipMethods[0] || {};
  const activeQrPath = activeMethod.qr_path || '';

  useEffect(() => {
    const isDirectUrl = /^https?:\/\//i.test(activeQrPath);
    if (
      !selectedTipUser?.user_id ||
      !activeQrPath ||
      isDirectUrl ||
      signedQrUrls[activeQrPath] ||
      !isSupabaseConfigured
    ) {
      return;
    }

    let active = true;
    const timer = setTimeout(() => {
      if (!active) return;
      setLoadingQr(true);
      supabase.functions
        .invoke('get-tip-qr-url', {
          body: {
            contributor_id: selectedTipUser.user_id,
            qr_path: activeQrPath,
          },
        })
        .then(({ data, error }) => {
          if (!active) return;
          if (!error && data?.signedUrl) {
            setSignedQrUrls((prev) => ({
              ...prev,
              [activeQrPath]: data.signedUrl,
            }));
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
  }, [selectedTipUser?.user_id, activeQrPath, signedQrUrls]);

  useEffect(() => {
    if (!isOpen || !isSupabaseConfigured) return;

    let active = true;
    const loadLeaderboard = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase.rpc('get_top_contributors', {
          limit_count: 15,
        });
        if (!active) return;
        if (!error && Array.isArray(data)) {
          setLeaders(data);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    const timer = setTimeout(() => {
      loadLeaderboard();
    }, 0);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const resolveQrUrl = (rawPath) => {
    if (!rawPath) return '';
    if (/^https?:\/\//i.test(rawPath)) return rawPath;
    return signedQrUrls[rawPath] || '';
  };

  const handleDownloadQr = async (user, qrPath) => {
    const qrUrl = resolveQrUrl(qrPath);
    if (!qrUrl) return;
    try {
      const res = await fetch(qrUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `halal-finder-tip-${user.full_name || 'contributor'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      const safeQrUrl = getSafeExternalUrl(qrUrl);
      if (safeQrUrl) window.open(safeQrUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const getRankBadge = (index) => {
    if (index === 0) {
      return (
        <span className="w-7 h-7 rounded-full bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center shadow-xs shrink-0">
          1
        </span>
      );
    }
    if (index === 1) {
      return (
        <span className="w-7 h-7 rounded-full bg-slate-300 text-slate-900 font-black text-xs flex items-center justify-center shrink-0">
          2
        </span>
      );
    }
    if (index === 2) {
      return (
        <span className="w-7 h-7 rounded-full bg-amber-700 text-white font-black text-xs flex items-center justify-center shrink-0">
          3
        </span>
      );
    }
    return (
      <span className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-bold text-xs flex items-center justify-center shrink-0">
        {index + 1}
      </span>
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs z-[1150] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[88dvh]"
      >
        {/* Header */}
        <div className="p-5 bg-gradient-to-r from-amber-500 via-emerald-600 to-teal-700 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5 text-amber-200" />
            </div>
            <div className="min-w-0">
              <h2 className="font-extrabold text-base truncate">
                {isId ? 'Papan Kontributor Teratas' : 'Top Contributors'}
              </h2>
              <p className="text-[11px] text-emerald-50 truncate">
                {isId
                  ? '+10 poin/spot tayang • +5 poin/ulasan berfoto • +2 poin/ulasan'
                  : '+10 pts/approved spot • +5 pts/photo review • +2 pts/review'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Daftar Peringkat */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span className="text-xs">
                {isId
                  ? 'Memuat peringkat kontributor...'
                  : 'Loading leaderboard...'}
              </span>
            </div>
          ) : leaders.length === 0 ? (
            <div className="text-center py-10 px-4 space-y-2">
              <p className="text-sm font-bold text-slate-800">
                {isId
                  ? 'Jadilah Kontributor Pertama!'
                  : 'Be the First Contributor!'}
              </p>
              <p className="text-xs text-slate-500">
                {isId
                  ? 'Usulkan restoran halal baru atau tulis ulasan dengan foto bukti halal untuk masuk ke papan peringkat.'
                  : 'Submit a new halal spot or post a review with halal proof photos to claim the #1 spot.'}
              </p>
            </div>
          ) : (
            leaders.map((person, index) => {
              const hasTip =
                (person.role === 'contributor' || person.role === 'admin') &&
                Boolean(person.tip_qr_url || person.tip_link);

              return (
                <div
                  key={person.user_id}
                  className={`p-3 rounded-2xl border flex items-center justify-between gap-2.5 ${
                    index === 0
                      ? 'bg-amber-50/60 border-amber-200'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {getRankBadge(index)}

                    {person.avatar_url ? (
                      <img
                        src={person.avatar_url}
                        alt={person.full_name}
                        className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-9 h-9 rounded-full bg-emerald-600 text-white font-bold text-xs flex items-center justify-center uppercase shrink-0">
                        {person.full_name.charAt(0)}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <p className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                          {person.full_name}
                        </p>
                        {(person.role === 'contributor' ||
                          person.role === 'admin') && (
                          <Award className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        )}
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                        <span className="inline-flex items-center gap-0.5">
                          <Utensils className="w-3 h-3 text-emerald-600" />
                          {person.approved_spots} spot
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <Camera className="w-3 h-3 text-sky-600" />
                          {person.photo_reviews}{' '}
                          {isId ? 'foto bukti' : 'proofs'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {hasTip && (
                      <button
                        type="button"
                        onClick={() => setSelectedTipUser(person)}
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[11px] font-bold flex items-center gap-1 transition cursor-pointer"
                        title={
                          isId
                            ? 'Apresiasi kontributor ini'
                            : 'Support this contributor'
                        }
                      >
                        <Heart className="w-3 h-3 fill-emerald-600 text-emerald-600" />
                        <span className="hidden sm:inline">Tip</span>
                      </button>
                    )}

                    <div className="px-2.5 py-1 rounded-xl bg-slate-900 text-white text-xs font-extrabold">
                      {person.points} pts
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer CTA */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-between gap-3 shrink-0 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          <p className="text-[11px] text-slate-600 leading-snug">
            {isId
              ? 'Bantu sesama traveler Muslim & aktifkan lencana QR Tip milikmu.'
              : 'Help fellow Muslim travelers & unlock your own Tip QR badge.'}
          </p>
          {onOpenSubmitSpot && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSubmitSpot();
              }}
              className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shrink-0 transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isId ? 'Tambah Spot' : 'Add Spot'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Pop-up QR Tip jika tombol Tip pada kontributor diklik */}
      {selectedTipUser && (
        <div
          onClick={() => setSelectedTipUser(null)}
          className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[1250] flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-sm w-full p-5 shadow-2xl border border-slate-200 space-y-4 text-center pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
          >
            <div className="space-y-1">
              {tipMethods.length > 1 ? (
                <div className="flex items-center justify-center gap-1.5 flex-wrap pb-1">
                  {tipMethods.map((method, idx) => (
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
                  {activeMethod.label ||
                    selectedTipUser.tip_method_label ||
                    'QRIS / E-Wallet'}
                </span>
              )}
              <h3 className="font-extrabold text-base text-slate-900 pt-1">
                {isId
                  ? `Apresiasi untuk ${selectedTipUser.full_name}`
                  : `Support ${selectedTipUser.full_name}`}
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                {selectedTipUser.tip_message ||
                  (isId
                    ? 'Terima kasih sudah berbagi informasi halal untuk sesama traveler!'
                    : 'Thank you for sharing verified halal spots with fellow travelers!')}
              </p>
            </div>

            {activeQrPath && (
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 inline-block">
                {resolveQrUrl(activeQrPath) ? (
                  <img
                    src={resolveQrUrl(activeQrPath)}
                    alt={`${activeMethod.label || 'Contributor'} QR`}
                    className="w-52 h-52 object-contain mx-auto rounded-xl bg-white p-1.5"
                  />
                ) : loadingQr ? (
                  <div className="w-52 h-52 flex items-center justify-center bg-white rounded-xl">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                  </div>
                ) : null}
              </div>
            )}

            <div className="space-y-2">
              {activeQrPath && (
                <button
                  type="button"
                  disabled={!resolveQrUrl(activeQrPath)}
                  onClick={() => handleDownloadQr(selectedTipUser, activeQrPath)}
                  className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {isId ? 'Simpan Gambar QR ke Galeri' : 'Save QR Image'}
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
                  <span>{isId ? 'Buka Link Apresiasi' : 'Open Tip Link'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}

              <button
                type="button"
                onClick={() => setSelectedTipUser(null)}
                className="w-full py-2 rounded-xl text-xs font-bold text-slate-500 hover:bg-slate-100 transition cursor-pointer"
              >
                {isId ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
