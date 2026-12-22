import { useState, useEffect } from 'react';
import { CheckCircle2, Flag, Loader2, ShieldCheck } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

// Cache ringan di memori per restaurant_id
const verificationCache = new Map();

export default function SpotVerificationBar({
  spot,
  currentUser,
  lang,
  onRequireAuth,
  onOpenReport,
}) {
  const isId = lang === 'id';
  const spotId = spot?.id != null ? String(spot.id) : '';

  const [summary, setSummary] = useState(() => {
    if (spotId && verificationCache.has(spotId)) {
      const cached = verificationCache.get(spotId);
      return {
        count: cached.count,
        latestVerifiedAt: cached.latestVerifiedAt,
        userVerified: Boolean(currentUser?.id && cached.userVerified),
      };
    }
    return { count: 0, latestVerifiedAt: null, userVerified: false };
  });
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!spotId || !isSupabaseConfigured) return;

    let active = true;
    supabase
      .rpc('get_spot_verification_summary', { target_restaurant_id: spotId })
      .then(({ data, error }) => {
        if (!active || error) return;
        const row = Array.isArray(data) ? data[0] : data;
        const count = Number(row?.total_count || 0);
        const latestVerifiedAt = row?.latest_verified_at || null;
        const userVerified = Boolean(currentUser?.id && row?.user_verified);

        verificationCache.set(spotId, {
          count,
          latestVerifiedAt,
          userVerified,
        });

        setSummary({
          count,
          latestVerifiedAt,
          userVerified,
        });
      });

    return () => {
      active = false;
    };
  }, [spotId, currentUser?.id]);

  if (!spot) return null;

  const formatMonthYear = (isoStr) => {
    if (!isoStr) return '';
    try {
      return new Intl.DateTimeFormat(isId ? 'id-ID' : 'en-US', {
        month: 'short',
        year: 'numeric',
      }).format(new Date(isoStr));
    } catch {
      return '';
    }
  };

  const handleVerifyAccurate = async () => {
    if (!currentUser) {
      onRequireAuth?.(
        isId
          ? 'Masuk sebentar untuk mengonfirmasi bahwa restoran ini masih buka & halal.'
          : 'Sign in briefly to verify this spot is still open and halal.'
      );
      return;
    }

    if (!isSupabaseConfigured || verifying) return;
    setVerifying(true);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase.from('spot_verifications').upsert(
        {
          restaurant_id: spotId,
          user_id: currentUser.id,
          verified_at: nowIso,
        },
        { onConflict: 'restaurant_id,user_id' }
      );

      if (error) throw error;

      const prev = verificationCache.get(spotId) || {
        count: summary.count,
        latestVerifiedAt: summary.latestVerifiedAt,
        verifiedUserIds: new Set(),
      };
      const wasVerified = prev.verifiedUserIds.has(currentUser.id);
      const nextUserIds = new Set(prev.verifiedUserIds);
      nextUserIds.add(currentUser.id);
      const nextCount = wasVerified ? prev.count : prev.count + 1;

      verificationCache.set(spotId, {
        count: nextCount,
        latestVerifiedAt: nowIso,
        verifiedUserIds: nextUserIds,
      });

      setSummary({
        count: nextCount,
        latestVerifiedAt: nowIso,
        userVerified: true,
      });
    } catch (err) {
      console.warn('Spot verification failed:', err);
    } finally {
      setVerifying(false);
    }
  };

  const verifiedMonthYear = formatMonthYear(summary.latestVerifiedAt);

  return (
    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-2.5">
      {summary.count > 0 && verifiedMonthYear && (
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
          <span>
            {isId
              ? `Terverifikasi komunitas • ${verifiedMonthYear} (${summary.count}x)`
              : `Community verified • ${verifiedMonthYear} (${summary.count}x)`}
          </span>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={verifying}
          onClick={handleVerifyAccurate}
          className={`py-2 px-2.5 rounded-xl text-[11px] font-bold border flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60 ${
            summary.userVerified
              ? 'bg-emerald-600 text-white border-emerald-600'
              : 'bg-white hover:bg-emerald-50 text-emerald-700 border-emerald-200'
          }`}
        >
          {verifying ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          )}
          <span className="truncate">
            {summary.userVerified
              ? isId
                ? 'Sudah Diverifikasi'
                : 'Verified by You'
              : isId
              ? 'Masih Buka & Halal'
              : 'Still Accurate'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onOpenReport?.(spot)}
          className="py-2 px-2.5 rounded-xl text-[11px] font-bold border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          <Flag className="w-3.5 h-3.5 text-amber-600 shrink-0" />
          <span className="truncate">
            {isId ? 'Laporkan / Update Info' : 'Report / Update Info'}
          </span>
        </button>
      </div>
    </div>
  );
}
