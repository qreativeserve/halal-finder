import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import {
  Search,
  MapPin,
  Tag,
  ShieldCheck,
  UserCheck,
  Sparkles,
  Navigation,
  Clock,
  Star,
  X,
  Copy,
  Check,
  Utensils,
  Globe,
  Plus,
  LocateFixed,
  Bookmark,
  Loader2,
  Image as ImageIcon,
  Share2,
  Shield,
  Flag,
  LogIn,
  LogOut,
} from 'lucide-react';
import {
  RESTAURANTS_DATA,
  HALAL_STATUS_CONFIG,
  UI_TEXT,
} from './data/restaurants';
import SubmitSpotModal from './components/SubmitSpotModal';
import CommunityReviews from './components/CommunityReviews';
import AdminModerationModal from './components/AdminModerationModal';
import ClaimReportModal from './components/ClaimReportModal';
import AuthModal from './components/AuthModal';
import { supabase, isSupabaseConfigured } from './lib/supabase';

function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

const createCustomPin = (status, isSelected) => {
  const color = HALAL_STATUS_CONFIG[status]?.color || '#059669';
  const scale = isSelected ? 'transform: scale(1.25); z-index: 1000;' : '';

  return L.divIcon({
    className: 'custom-halal-pin',
    html: `
      <div style="${scale} transition: all 0.2s ease;">
        <svg width="36" height="44" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M18 0C8.05888 0 0 8.05888 0 18C0 30.5 18 44 18 44C18 44 36 30.5 36 18C36 8.05888 27.9411 0 18 0Z" fill="${color}"/>
          <circle cx="18" cy="17" r="7" fill="white"/>
        </svg>
      </div>
    `,
    iconSize: [36, 44],
    iconAnchor: [18, 44],
    popupAnchor: [0, -40],
  });
};

const userLocationIcon = L.divIcon({
  className: 'user-location-pin',
  html: `
    <div style="position: relative; width: 22px; height: 22px;">
      <div style="position: absolute; inset: 0; background: #2563eb; border-radius: 9999px; opacity: 0.35; animation: ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite;"></div>
      <div style="position: absolute; inset: 3px; background: #2563eb; border: 2.5px solid white; border-radius: 9999px; box-shadow: 0 2px 6px rgba(0,0,0,0.35);"></div>
    </div>
  `,
  iconSize: [22, 22],
  iconAnchor: [11, 11],
});

function MapController({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.flyTo(center, zoom, { duration: 1.0 });
    }
  }, [center, zoom, map]);
  return null;
}

function MainMapRightClickHandler({ onRightClickMap }) {
  useMapEvents({
    contextmenu(e) {
      onRightClickMap({ lat: e.latlng.lat, lng: e.latlng.lng });
    },
  });
  return null;
}

export default function App() {
  const [lang, setLang] = useState('en');
  const t = UI_TEXT[lang];

  // State Autentikasi (Guest boleh browse, wajib login untuk kontribusi)
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authReasonText, setAuthReasonText] = useState('');
  const pendingActionRef = useRef(null);

  const [restaurants, setRestaurants] = useState(() => {
    try {
      const cached = localStorage.getItem('halalfinder_cached_spots');
      return cached ? JSON.parse(cached) : RESTAURANTS_DATA;
    } catch {
      return RESTAURANTS_DATA;
    }
  });

  const [savedIds, setSavedIds] = useState(() => {
    try {
      const saved = localStorage.getItem('halalfinder_saved_ids');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('all');
  const [selectedCity, setSelectedCity] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [onlyPromo, setOnlyPromo] = useState(false);
  const [onlyPrayerRoom, setOnlyPrayerRoom] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);

  const [userLocation, setUserLocation] = useState(null);
  const [locatingUser, setLocatingUser] = useState(false);

  const [activeResto, setActiveResto] = useState(null);
  const [detailModalResto, setDetailModalResto] = useState(null);
  const [copiedCode, setCopiedCode] = useState(null);
  const [sharedLinkCopied, setSharedLinkCopied] = useState(false);

  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [claimTargetResto, setClaimTargetResto] = useState(null);

  const hasHandledDeepLink = useRef(false);

  const [mapView, setMapView] = useState({
    center: [35.6895, 138.5],
    zoom: 6,
  });

  // Pantau sesi login user secara real-time
  useEffect(() => {
    if (!isSupabaseConfigured) return;

    supabase.auth.getSession().then(({ data: { session } }) => {
      setCurrentUser(session?.user ?? null);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const loggedInUser = session?.user ?? null;
      setCurrentUser(loggedInUser);

      // Lanjutkan aksi tertunda otomatis begitu user selesai login
      if (loggedInUser && pendingActionRef.current) {
        const actionToRun = pendingActionRef.current;
        pendingActionRef.current = null;
        actionToRun();
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Helper penjaga aksi: bebas jika sudah login, tampilkan AuthModal jika masih guest
  const requireAuth = useCallback(
    (actionFn, customReason = '') => {
      if (!isSupabaseConfigured || currentUser) {
        actionFn();
      } else {
        pendingActionRef.current = actionFn;
        setAuthReasonText(customReason);
        setIsAuthModalOpen(true);
      }
    },
    [currentUser]
  );

  const handleSignOut = async () => {
    if (!isSupabaseConfigured) return;
    await supabase.auth.signOut();
    setCurrentUser(null);
  };

  // Sinkronisasi daftar restoran yang sudah disetujui dari Supabase
  const loadFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data, error } = await supabase
      .from('restaurants')
      .select('*')
      .eq('is_approved', true)
      .order('created_at', { ascending: false });

    if (!error && data) {
      const formatted = data.map((row) => ({
        id: row.id,
        name: row.name,
        country: row.country || 'Japan',
        city: row.city,
        area: row.area,
        cuisine: { en: row.cuisine_en, id: row.cuisine_id },
        address: row.address,
        localAddress: row.local_address,
        lat: row.lat,
        lng: row.lng,
        halalStatus: row.halal_status,
        certifier: { en: row.certifier, id: row.certifier },
        verificationNote: {
          en: row.verification_note_en,
          id: row.verification_note_id,
        },
        certificateUrl: row.certificate_url,
        openingHours: row.opening_hours,
        hasPrayerRoom: row.has_prayer_room,
        rating: Number(row.rating) || 5.0,
        reviewCount: row.review_count || 1,
        promo: row.promo_code
          ? {
              title: { en: row.promo_title_en, id: row.promo_title_id },
              code: row.promo_code,
              validUntil: {
                en: row.promo_valid_until,
                id: row.promo_valid_until,
              },
            }
          : null,
      }));

      const merged = [...formatted, ...RESTAURANTS_DATA];
      setRestaurants(merged);
      try {
        localStorage.setItem('halalfinder_cached_spots', JSON.stringify(merged));
      } catch {
        // Abaikan jika kuota storage penuh
      }
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      loadFromSupabase();
    }, 0);
    return () => clearTimeout(id);
  }, [loadFromSupabase]);

  // Tangkap deep link ?spot=<id>
  useEffect(() => {
    if (hasHandledDeepLink.current || restaurants.length === 0) return;

    const params = new URLSearchParams(window.location.search);
    const spotId = params.get('spot');
    if (spotId) {
      const target = restaurants.find((r) => String(r.id) === spotId);
      if (target) {
        hasHandledDeepLink.current = true;
        const id = setTimeout(() => {
          setActiveResto(target);
          setMapView({ center: [target.lat, target.lng], zoom: 16 });
          setDetailModalResto(target);
        }, 0);
        return () => clearTimeout(id);
      }
    }
  }, [restaurants]);

  const toggleSaveOffline = (restoId) => {
    setSavedIds((prev) => {
      const next = prev.includes(restoId)
        ? prev.filter((id) => id !== restoId)
        : [...prev, restoId];
      try {
        localStorage.setItem('halalfinder_saved_ids', JSON.stringify(next));
      } catch {
        // Abaikan
      }
      return next;
    });
  };

  const handleFindNearMe = () => {
    if (!navigator.geolocation) {
      alert(t.gpsErrorMsg);
      return;
    }
    setLocatingUser(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setUserLocation(coords);
        setSelectedCountry('all');
        setSelectedCity('all');
        setMapView({ center: [coords.lat, coords.lng], zoom: 14 });
        setLocatingUser(false);
      },
      () => {
        alert(t.gpsErrorMsg);
        setLocatingUser(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  // Daftar negara & kota dinamis dari seluruh data restoran
  const availableCountries = useMemo(() => {
    const set = new Set(
      restaurants.map((r) => r.country || 'Japan').filter(Boolean)
    );
    return Array.from(set).sort();
  }, [restaurants]);

  const availableCities = useMemo(() => {
    const source =
      selectedCountry === 'all'
        ? restaurants
        : restaurants.filter((r) => (r.country || 'Japan') === selectedCountry);

    const set = new Set(source.map((r) => r.city).filter(Boolean));
    return Array.from(set).sort();
  }, [restaurants, selectedCountry]);

  const flyToLocationGroup = (countryVal, cityVal) => {
    if (countryVal === 'all' && cityVal === 'all') {
      setMapView({ center: [28.0, 95.0], zoom: 3 });
      return;
    }

    const matching = restaurants.filter((r) => {
      const matchCountry =
        countryVal === 'all' || (r.country || 'Japan') === countryVal;
      const matchCity = cityVal === 'all' || r.city === cityVal;
      return matchCountry && matchCity;
    });

    if (matching.length > 0) {
      const avgLat =
        matching.reduce((sum, item) => sum + item.lat, 0) / matching.length;
      const avgLng =
        matching.reduce((sum, item) => sum + item.lng, 0) / matching.length;
      const targetZoom = cityVal !== 'all' ? 12 : 6;
      setMapView({ center: [avgLat, avgLng], zoom: targetZoom });
    }
  };

  const handleCountryChange = (newCountry) => {
    setSelectedCountry(newCountry);
    setSelectedCity('all');
    setActiveResto(null);
    flyToLocationGroup(newCountry, 'all');
  };

  const handleCityChange = (newCity) => {
    setSelectedCity(newCity);
    setActiveResto(null);
    flyToLocationGroup(selectedCountry, newCity);
  };

  const filteredRestaurants = useMemo(() => {
    const q = searchQuery.toLowerCase();

    const filtered = restaurants
      .filter((resto) => {
        const matchesSearch =
          resto.name.toLowerCase().includes(q) ||
          resto.cuisine.en.toLowerCase().includes(q) ||
          resto.cuisine.id.toLowerCase().includes(q) ||
          resto.area.toLowerCase().includes(q) ||
          resto.city.toLowerCase().includes(q) ||
          (resto.country || 'Japan').toLowerCase().includes(q);

        const matchesCountry =
          selectedCountry === 'all' ||
          (resto.country || 'Japan') === selectedCountry;

        const matchesCity =
          selectedCity === 'all' || resto.city === selectedCity;

        const matchesStatus =
          statusFilter === 'all' || resto.halalStatus === statusFilter;

        const matchesPromo = !onlyPromo || Boolean(resto.promo);
        const matchesPrayerRoom = !onlyPrayerRoom || resto.hasPrayerRoom;
        const matchesSaved = !onlySaved || savedIds.includes(resto.id);

        return (
          matchesSearch &&
          matchesCountry &&
          matchesCity &&
          matchesStatus &&
          matchesPromo &&
          matchesPrayerRoom &&
          matchesSaved
        );
      })
      .map((resto) => ({
        ...resto,
        distanceKm: userLocation
          ? calculateDistanceKm(
              userLocation.lat,
              userLocation.lng,
              resto.lat,
              resto.lng
            )
          : null,
      }));

    if (userLocation) {
      filtered.sort((a, b) => a.distanceKm - b.distanceKm);
    }

    return filtered;
  }, [
    restaurants,
    searchQuery,
    selectedCountry,
    selectedCity,
    statusFilter,
    onlyPromo,
    onlyPrayerRoom,
    onlySaved,
    savedIds,
    userLocation,
  ]);

  const handleRestoSelect = (resto) => {
    setActiveResto(resto);
    setMapView({ center: [resto.lat, resto.lng], zoom: 15 });
  };

  const handleCopyPromo = (code) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleShareResto = async (resto) => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?spot=${encodeURIComponent(
      resto.id
    )}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${resto.name} - HalalFinder Global`,
          text: `${resto.name} (${HALAL_STATUS_CONFIG[resto.halalStatus].label[lang]}) - ${resto.address}`,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }

    await navigator.clipboard.writeText(shareUrl);
    setSharedLinkCopied(true);
    setTimeout(() => setSharedLinkCopied(false), 2500);
  };

  const handleReviewAdded = (restoId, newRating) => {
    setRestaurants((prev) =>
      prev.map((r) => {
        if (r.id !== restoId) return r;
        const updatedCount = (r.reviewCount || 1) + 1;
        const updatedRating = Number(
          (
            ((r.rating || 5) * (r.reviewCount || 1) + newRating) /
            updatedCount
          ).toFixed(1)
        );
        return { ...r, rating: updatedRating, reviewCount: updatedCount };
      })
    );
  };

  const renderStatusIcon = (status) => {
    if (status === 'certified') return <ShieldCheck className="w-3.5 h-3.5" />;
    if (status === 'muslim_owned') return <UserCheck className="w-3.5 h-3.5" />;
    return <Sparkles className="w-3.5 h-3.5" />;
  };

  const userDisplayName =
    currentUser?.user_metadata?.full_name ||
    currentUser?.email?.split('@')[0] ||
    'User';

  return (
    <div className="flex flex-col h-screen bg-slate-50 text-slate-800 overflow-hidden">
      {/* HEADER & FILTER BAR */}
      <header className="bg-white border-b border-slate-200 px-4 py-3 z-20 shadow-xs">
        <div className="max-w-7xl mx-auto flex flex-col gap-3">
          {/* Baris 1: Brand + Search + Near Me + Negara/Kota + Bahasa + Aksi + Akun */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm">
                <Utensils className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-bold text-base leading-tight text-slate-900">
                  HalalFinder Global
                </h1>
                <p className="text-xs text-slate-500">{t.subtitle}</p>
              </div>
            </div>

            {/* Input Pencarian */}
            <div className="relative flex-1 min-w-[190px] max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full pl-9 pr-4 py-2 text-sm bg-slate-100 border border-transparent focus:bg-white focus:border-emerald-500 rounded-xl outline-none transition"
              />
            </div>

            {/* Kontrol Navigasi & Akun */}
            <div className="flex items-center gap-2 overflow-x-auto">
              {/* Tombol GPS Near Me */}
              <button
                onClick={handleFindNearMe}
                disabled={locatingUser}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border transition cursor-pointer ${
                  userLocation
                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                    : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                }`}
              >
                {locatingUser ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5" />
                )}
                {locatingUser ? t.locatingBtn : t.nearMeBtn}
              </button>

              {/* Dropdown Negara & Kota Dinamis */}
              <div className="flex items-center gap-1.5">
                <select
                  value={selectedCountry}
                  onChange={(e) => handleCountryChange(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 focus:border-emerald-500 outline-none cursor-pointer"
                >
                  <option value="all">{t.allCountries || 'All Countries'}</option>
                  {availableCountries.map((country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedCity}
                  onChange={(e) => handleCityChange(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200 focus:border-emerald-500 outline-none cursor-pointer"
                >
                  <option value="all">{t.allCities || 'All Cities'}</option>
                  {availableCities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              {/* Switch Bahasa EN / ID */}
              <div
                className="inline-flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200"
                title="Switch Language / Ganti Bahasa"
              >
                <Globe className="w-3.5 h-3.5 text-slate-500 ml-2 mr-1" />
                <button
                  onClick={() => setLang('en')}
                  className={`px-2 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    lang === 'en'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  EN
                </button>
                <button
                  onClick={() => setLang('id')}
                  className={`px-2 py-1 rounded-md text-xs font-bold transition cursor-pointer ${
                    lang === 'id'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  ID
                </button>
              </div>

              {/* Tombol Tambah Restoran / Promo (Wajib Login) */}
              <button
                onClick={() =>
                  requireAuth(
                    () => setIsSubmitModalOpen(true),
                    lang === 'id'
                      ? 'Masuk sebentar untuk menambahkan restoran halal atau promo usaha baru.'
                      : 'Sign in briefly to submit a new halal restaurant or business promo.'
                  )
                }
                className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shadow-2xs transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {t.submitSpotBtn}
              </button>

              {/* Status Login / Profil User di Pojok Kanan */}
              {currentUser ? (
                <div className="flex items-center gap-1.5 pl-1">
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold">
                    {currentUser.user_metadata?.avatar_url ? (
                      <img
                        src={currentUser.user_metadata.avatar_url}
                        alt={userDisplayName}
                        className="w-4 h-4 rounded-full object-cover"
                      />
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] flex items-center justify-center uppercase">
                        {userDisplayName.charAt(0)}
                      </span>
                    )}
                    <span className="max-w-[90px] truncate">
                      {userDisplayName}
                    </span>
                  </div>
                  <button
                    onClick={handleSignOut}
                    title={lang === 'id' ? 'Keluar Akun' : 'Sign Out'}
                    className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => {
                    pendingActionRef.current = null;
                    setAuthReasonText('');
                    setIsAuthModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  {lang === 'id' ? 'Masuk' : 'Sign In'}
                </button>
              )}

              {/* Tombol Moderasi Admin */}
              <button
                onClick={() => setIsAdminModalOpen(true)}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                title={t.adminTitle}
              >
                <Shield className="w-3.5 h-3.5" />
                {t.adminBtn}
              </button>
            </div>
          </div>

          {/* Baris 2: Filter Status Kehalalan, Promo, Musala & Tersimpan */}
          <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
            <button
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                statusFilter === 'all'
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.allStatus}
            </button>

            {Object.entries(HALAL_STATUS_CONFIG).map(([key, cfg]) => (
              <button
                key={key}
                onClick={() => setStatusFilter(key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${cfg.dotColor}`} />
                {cfg.label[lang]}
              </button>
            ))}

            <div className="h-4 w-px bg-slate-200 mx-1" />

            <button
              onClick={() => setOnlyPromo(!onlyPromo)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer whitespace-nowrap ${
                onlyPromo
                  ? 'bg-rose-600 text-white border-rose-600 shadow-xs'
                  : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              {t.hasPromo} ({restaurants.filter((r) => r.promo).length})
            </button>

            <button
              onClick={() => setOnlyPrayerRoom(!onlyPrayerRoom)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                onlyPrayerRoom
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.hasPrayerRoom}
            </button>

            <button
              onClick={() => setOnlySaved(!onlySaved)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition cursor-pointer whitespace-nowrap ${
                onlySaved
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              {t.savedTab} ({savedIds.length})
            </button>
          </div>
        </div>
      </header>

      {/* KONTEN UTAMA: SIDEBAR DAFTAR + PETA INTERAKTIF */}
      <main className="flex-1 flex flex-col-reverse md:flex-row overflow-hidden">
        {/* PANEL KIRI: DAFTAR RESTORAN */}
        <section className="w-full md:w-[420px] lg:w-[460px] h-1/2 md:h-full bg-white border-t md:border-t-0 md:border-r border-slate-200 flex flex-col overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-600">
              {t.showingCount(filteredRestaurants.length)}
            </span>
            {(statusFilter !== 'all' ||
              onlyPromo ||
              onlyPrayerRoom ||
              onlySaved ||
              selectedCountry !== 'all' ||
              selectedCity !== 'all' ||
              searchQuery) && (
              <button
                onClick={() => {
                  setStatusFilter('all');
                  setOnlyPromo(false);
                  setOnlyPrayerRoom(false);
                  setOnlySaved(false);
                  setSelectedCountry('all');
                  setSelectedCity('all');
                  setSearchQuery('');
                }}
                className="text-xs text-emerald-700 hover:underline font-medium cursor-pointer"
              >
                {t.resetFilter}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-3">
            {filteredRestaurants.length === 0 ? (
              <div className="text-center py-12 px-4">
                <p className="text-sm font-medium text-slate-700">
                  {t.emptyTitle}
                </p>
                <p className="text-xs text-slate-500 mt-1">{t.emptyDesc}</p>
              </div>
            ) : (
              filteredRestaurants.map((resto) => {
                const statusCfg = HALAL_STATUS_CONFIG[resto.halalStatus];
                const isSelected = activeResto?.id === resto.id;
                const isSaved = savedIds.includes(resto.id);

                return (
                  <div
                    key={resto.id}
                    onClick={() => handleRestoSelect(resto)}
                    className={`p-3.5 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-50/40 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:shadow-xs'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border ${statusCfg.badgeBg}`}
                        >
                          {renderStatusIcon(resto.halalStatus)}
                          {statusCfg.label[lang]}
                        </span>

                        {resto.distanceKm !== null && (
                          <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                            {formatDistance(resto.distanceKm)}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="flex items-center gap-1 text-xs font-semibold text-slate-700">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          <span>{resto.rating}</span>
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSaveOffline(resto.id);
                          }}
                          title={isSaved ? t.savedOfflineBtn : t.saveOfflineBtn}
                          className={`p-1 rounded-lg border transition cursor-pointer ${
                            isSaved
                              ? 'bg-amber-50 border-amber-300 text-amber-600'
                              : 'bg-white border-slate-200 text-slate-400 hover:text-slate-700'
                          }`}
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 ${
                              isSaved ? 'fill-amber-500' : ''
                            }`}
                          />
                        </button>
                      </div>
                    </div>

                    <h2 className="font-bold text-sm text-slate-900">
                      {resto.name}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {resto.cuisine[lang]} • {resto.area}, {resto.city}
                    </p>

                    {resto.promo && (
                      <div className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-rose-700 text-xs font-medium truncate">
                          <Tag className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {resto.promo.title[lang]}
                          </span>
                        </div>
                        <span className="text-[10px] font-bold uppercase tracking-wider bg-rose-600 text-white px-1.5 py-0.5 rounded shrink-0">
                          Promo
                        </span>
                      </div>
                    )}

                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2 text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          {resto.openingHours.split(',')[0]}
                        </span>
                        {resto.hasPrayerRoom && (
                          <span className="px-1.5 py-0.5 bg-teal-50 text-teal-700 rounded font-medium text-[11px]">
                            {t.prayerRoomBadge}
                          </span>
                        )}
                      </div>

                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setDetailModalResto(resto);
                        }}
                        className="font-semibold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                      >
                        {t.detailsBtn}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* PANEL KANAN: PETA LEAFLET */}
        <section className="flex-1 h-1/2 md:h-full relative z-10">
          <MapContainer
            center={mapView.center}
            zoom={mapView.zoom}
            className="w-full h-full"
          >
            <TileLayer
              attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapController center={mapView.center} zoom={mapView.zoom} />

            <MainMapRightClickHandler
              onRightClickMap={(coords) =>
                requireAuth(
                  () => {
                    setPickedCoords(coords);
                    setIsSubmitModalOpen(true);
                  },
                  lang === 'id'
                    ? 'Masuk terlebih dahulu untuk menandai lokasi restoran halal baru di peta.'
                    : 'Sign in first to pin a new halal restaurant on the map.'
                )
              }
            />

            {userLocation && (
              <Marker
                position={[userLocation.lat, userLocation.lng]}
                icon={userLocationIcon}
              >
                <Popup>
                  <span className="text-xs font-bold text-blue-700">
                    Your Current Location
                  </span>
                </Popup>
              </Marker>
            )}

            {filteredRestaurants.map((resto) => {
              const statusCfg = HALAL_STATUS_CONFIG[resto.halalStatus];
              return (
                <Marker
                  key={resto.id}
                  position={[resto.lat, resto.lng]}
                  icon={createCustomPin(
                    resto.halalStatus,
                    activeResto?.id === resto.id
                  )}
                  eventHandlers={{
                    click: () => setActiveResto(resto),
                  }}
                >
                  <Popup>
                    <div className="min-w-[215px]">
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold border ${statusCfg.badgeBg}`}
                        >
                          {statusCfg.label[lang]}
                        </span>
                        {resto.distanceKm !== null && (
                          <span className="text-[10px] font-bold text-blue-700">
                            {formatDistance(resto.distanceKm)}
                          </span>
                        )}
                      </div>
                      <h3 className="font-bold text-sm text-slate-900 leading-snug">
                        {resto.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {resto.cuisine[lang]}
                      </p>

                      {resto.promo && (
                        <div className="mt-2 p-1.5 bg-rose-50 border border-rose-200 rounded text-[11px] text-rose-700 font-medium">
                          🎁 {resto.promo.title[lang]}
                        </div>
                      )}

                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          onClick={() => setDetailModalResto(resto)}
                          className="flex-1 py-1.5 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg transition cursor-pointer"
                        >
                          {t.popupBtn}
                        </button>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              );
            })}
          </MapContainer>

          {/* Legenda Warna Pin Mengambang */}
          <div className="hidden sm:flex items-center gap-3 bg-white/95 backdrop-blur-xs px-3.5 py-2 rounded-xl shadow-md border border-slate-200 absolute bottom-5 left-5 z-[1000] text-xs">
            {Object.entries(HALAL_STATUS_CONFIG).map(([key, cfg]) => (
              <div key={key} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${cfg.dotColor}`} />
                <span className="font-medium text-slate-700">
                  {cfg.shortLabel[lang]}
                </span>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* MODAL DETAIL RESTORAN, BUKTI HALAL, PROMO & ULASAN */}
      {detailModalResto && (
        <div
          onClick={() => setDetailModalResto(null)}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-lg w-full p-5 shadow-xl border border-slate-200 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            {/* Header Modal */}
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                      HALAL_STATUS_CONFIG[detailModalResto.halalStatus].badgeBg
                    }`}
                  >
                    {renderStatusIcon(detailModalResto.halalStatus)}
                    {HALAL_STATUS_CONFIG[detailModalResto.halalStatus].label[lang]}
                  </span>
                  {detailModalResto.distanceKm !== null && (
                    <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md">
                      {formatDistance(detailModalResto.distanceKm)} {t.awaySuffix}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-bold text-slate-900 mt-1.5">
                  {detailModalResto.name}
                </h2>
                <p className="text-xs text-slate-500">
                  {detailModalResto.cuisine[lang]} • {detailModalResto.city}
                </p>
              </div>
              <button
                onClick={() => setDetailModalResto(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Kotak Verifikasi Kehalalan */}
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
              <p className="text-xs font-bold text-emerald-900">
                {t.verificationTitle}: {detailModalResto.certifier[lang]}
              </p>
              <p className="text-xs text-emerald-800 leading-relaxed">
                {detailModalResto.verificationNote[lang]}
              </p>

              {detailModalResto.certificateUrl && (
                <div className="pt-1.5">
                  <p className="text-[11px] font-semibold text-emerald-900 flex items-center gap-1 mb-1.5">
                    <ImageIcon className="w-3.5 h-3.5" />
                    {t.proofPhotoLabel}
                  </p>
                  <a
                    href={detailModalResto.certificateUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <img
                      src={detailModalResto.certificateUrl}
                      alt="Halal Certificate Proof"
                      className="w-full max-h-48 object-cover rounded-lg border border-emerald-300 hover:opacity-95 transition"
                    />
                  </a>
                </div>
              )}
            </div>

            {/* Kotak Kupon Promo Restoran */}
            {detailModalResto.promo && (
              <div className="p-4 rounded-xl bg-gradient-to-r from-rose-50 to-orange-50 border border-rose-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
                    <Tag className="w-4 h-4" />
                    {t.promoHeader}
                  </span>
                  <span className="text-[11px] text-rose-600">
                    {t.validUntil} {detailModalResto.promo.validUntil[lang]}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900">
                  {detailModalResto.promo.title[lang]}
                </p>
                <div className="flex items-center justify-between bg-white px-3 py-2 rounded-lg border border-dashed border-rose-300">
                  <code className="text-xs font-bold tracking-wider text-rose-700">
                    {detailModalResto.promo.code}
                  </code>
                  <button
                    onClick={() =>
                      handleCopyPromo(detailModalResto.promo.code)
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-rose-700 cursor-pointer"
                  >
                    {copiedCode === detailModalResto.promo.code ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        {t.copied}
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        {t.copyCode}
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Informasi Lokasi & Jam Buka */}
            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{detailModalResto.address}</p>
                  {detailModalResto.localAddress && (
                    <div className="bg-slate-100 px-2.5 py-1.5 rounded-lg border border-slate-200">
                      <span className="block text-[10px] font-semibold text-slate-500">
                        {t.localAddressLabel}
                      </span>
                      <span className="font-medium text-slate-800">
                        {detailModalResto.localAddress}
                      </span>
                    </div>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>
                  {t.openingHoursLabel}: {detailModalResto.openingHours}
                </span>
              </div>
            </div>

            {/* Bagian Ulasan Komunitas (Wajib Login saat klik + Add Review) */}
            <CommunityReviews
              key={`${detailModalResto.id}-${currentUser?.id || 'guest'}`}
              restaurantId={detailModalResto.id}
              lang={lang}
              currentUser={currentUser}
              onRequireLogin={(resumeReviewFn) =>
                requireAuth(
                  resumeReviewFn,
                  lang === 'id'
                    ? 'Masuk sebentar untuk membagikan ulasan atau foto bukti halal.'
                    : 'Sign in briefly to share a review or halal proof photo.'
                )
              }
              onReviewAdded={handleReviewAdded}
            />

            {/* Baris Tombol Aksi */}
            <div className="pt-2 flex flex-wrap gap-2">
              <button
                onClick={() => toggleSaveOffline(detailModalResto.id)}
                className={`py-2.5 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  savedIds.includes(detailModalResto.id)
                    ? 'bg-amber-50 border-amber-300 text-amber-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    savedIds.includes(detailModalResto.id)
                      ? 'fill-amber-500 text-amber-500'
                      : ''
                  }`}
                />
                {savedIds.includes(detailModalResto.id)
                  ? t.savedOfflineBtn
                  : t.saveOfflineBtn}
              </button>

              <button
                onClick={() => handleShareResto(detailModalResto)}
                className="py-2.5 px-3 rounded-xl text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {sharedLinkCopied ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    {t.linkCopied}
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4" />
                    {t.shareBtn}
                  </>
                )}
              </button>

              <button
                onClick={() =>
                  requireAuth(
                    () => setClaimTargetResto(detailModalResto),
                    lang === 'id'
                      ? 'Masuk untuk mengklaim kepemilikan usaha atau melaporkan pembaruan.'
                      : 'Sign in to claim business ownership or report an update.'
                  )
                }
                className="py-2.5 px-3 rounded-xl text-xs font-semibold border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 flex items-center justify-center gap-1 transition cursor-pointer"
                title={t.claimModalTitle}
              >
                <Flag className="w-3.5 h-3.5" />
                <span>{t.claimReportBtn}</span>
              </button>

              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                  detailModalResto.name + ' ' + detailModalResto.address
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 min-w-[170px] py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl flex items-center justify-center gap-2 transition"
              >
                <Navigation className="w-4 h-4" />
                {t.openMapsBtn}
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SUBMIT TEMPAT BARU / PROMO */}
      {isSubmitModalOpen && (
        <SubmitSpotModal
          isOpen={isSubmitModalOpen}
          onClose={() => {
            setIsSubmitModalOpen(false);
            setPickedCoords(null);
          }}
          initialCoords={pickedCoords}
          lang={lang}
          currentUser={currentUser}
          onSuccess={(newSpot) => {
            setRestaurants((prev) => {
              const updated = [newSpot, ...prev];
              try {
                localStorage.setItem(
                  'halalfinder_cached_spots',
                  JSON.stringify(updated)
                );
              } catch {
                // Abaikan
              }
              return updated;
            });
            handleRestoSelect(newSpot);
          }}
        />
      )}

      {/* MODAL MODERASI ADMIN */}
      <AdminModerationModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        lang={lang}
        onDataChanged={loadFromSupabase}
      />

      {/* MODAL KLAIM USAHA & LAPORAN PERUBAHAN */}
      {claimTargetResto && (
        <ClaimReportModal
          isOpen={Boolean(claimTargetResto)}
          onClose={() => setClaimTargetResto(null)}
          restaurant={claimTargetResto}
          lang={lang}
          currentUser={currentUser}
        />
      )}

      {/* MODAL LOGIN KONTRIBUTOR */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        lang={lang}
        reasonText={authReasonText}
      />
    </div>
  );
}
