import { useState, useEffect } from 'react';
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
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { HALAL_STATUS_CONFIG } from '../data/restaurants';

export default function MyActivityModal({
  isOpen,
  onClose,
  currentUser,
  lang,
  restaurants = [],
  onSelectSpot,
}) {
  const isId = lang === 'id';
  const [activeTab, setActiveTab] = useState('spots');
  const [mySpots, setMySpots] = useState([]);
  const [myReviews, setMyReviews] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !currentUser || !isSupabaseConfigured) return;

    let isMounted = true;
    const fetchUserActivity = async () => {
      setLoading(true);
      try {
        const [spotsRes, reviewsRes] = await Promise.all([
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
        ]);

        if (!isMounted) return;
        if (!spotsRes.error && spotsRes.data) setMySpots(spotsRes.data);
        if (!reviewsRes.error && reviewsRes.data) setMyReviews(reviewsRes.data);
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

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[1150] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[85dvh]"
      >
        {/* Header Profil */}
        <div className="p-5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {currentUser.user_metadata?.avatar_url ? (
              <img
                src={currentUser.user_metadata.avatar_url}
                alt={displayName}
                className="w-11 h-11 rounded-full object-cover border-2 border-white/80 shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-full bg-white/20 border-2 border-white/70 flex items-center justify-center font-bold text-base uppercase shrink-0">
                {displayName.charAt(0)}
              </div>
            )}
            <div className="min-w-0">
              <h2 className="font-bold text-base truncate">{displayName}</h2>
              <p className="text-xs text-emerald-100 truncate">
                {currentUser.email}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigasi Kontribusi */}
        <div className="flex border-b border-slate-200 bg-slate-50 px-4 pt-2 gap-2 shrink-0">
          <button
            onClick={() => setActiveTab('spots')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === 'spots'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <Utensils className="w-3.5 h-3.5" />
            <span>
              {isId
                ? `Tempat Diusulkan (${mySpots.length})`
                : `Submitted Spots (${mySpots.length})`}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('reviews')}
            className={`pb-2.5 px-3 text-xs font-bold border-b-2 flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === 'reviews'
                ? 'border-emerald-600 text-emerald-700'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>
              {isId
                ? `Ulasanku (${myReviews.length})`
                : `My Reviews (${myReviews.length})`}
            </span>
          </button>
        </div>

        {/* Isi Daftar Kontribusi */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span className="text-xs">
                {isId ? 'Memuat riwayat kontribusi...' : 'Loading activity...'}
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
                    ? 'Bantu wisatawan Muslim lain dengan menambahkan restoran halal favoritmu.'
                    : 'Help fellow Muslim travelers by submitting your favorite halal restaurants.'}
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
          ) : myReviews.length === 0 ? (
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
          )}
        </div>
      </div>
    </div>
  );
}
