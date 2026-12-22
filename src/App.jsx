import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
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
  ShieldCheck,
  UserCheck,
  Sparkles,
  Navigation,
  Clock,
  Star,
  X,
  Copy,
  Check,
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
  Map as MapIcon,
  List,
  ChevronRight,
  Globe,
  Languages,
  ExternalLink,
  Trophy,
  SlidersHorizontal,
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
import MyActivityModal from './components/MyActivityModal';
import FilterSelect from './components/FilterSelect';
import ContributorTipCard from './components/ContributorTipCard';
import DietaryCardModal from './components/DietaryCardModal';
import LeaderboardModal from './components/LeaderboardModal';
import PrayerAndMosqueSection from './components/PrayerAndMosqueSection';
import SpotVerificationBar from './components/SpotVerificationBar';
import LegalPages from './components/LegalPages';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { getSafeExternalUrl } from './utils/urlSafety';
import {
  getOpenStatus,
  isLateNightOr24H,
  matchesAlcoholFree,
  matchesVegetarianFriendly,
} from './utils/openingHours';
import {
  readSpotsFromIDB,
  writeSpotsToIDB,
  readLastSpotCount,
  clearLegacySpotsLocalStorage,
} from './utils/spotsCache';

const FOUNDER_USER_ID = import.meta.env.VITE_FOUNDER_USER_ID || '';

function normalizeSupabaseSpot(row) {
  if (!row) return null;
  const lat = Number(row.lat ?? row.latitude);
  const lng = Number(row.lng ?? row.longitude);
  const rawCuisineEn =
    (typeof row.cuisine === 'object' ? row.cuisine?.en : row.cuisine) ||
    row.cuisine_en ||
    'Halal Food';
  const rawCuisineId =
    (typeof row.cuisine === 'object' ? row.cuisine?.id : row.cuisine) ||
    row.cuisine_id ||
    rawCuisineEn ||
    'Makanan Halal';
  const rawCertEn =
    (typeof row.certifier === 'object' ? row.certifier?.en : row.certifier) ||
    'Halal';
  const rawCertId =
    (typeof row.certifier === 'object' ? row.certifier?.id : row.certifier) ||
    rawCertEn;
  const rawStatus = row.halalStatus || row.halal_status || 'certified';
  const safeStatus = HALAL_STATUS_CONFIG[rawStatus] ? rawStatus : 'certified';

  return {
    id: row.id,
    user_id: row.user_id || row.userId || null,
    name: row.name || '',
    country: row.country || 'Japan',
    city: row.city || '',
    area: row.area || '',
    cuisine: {
      en: rawCuisineEn,
      id: rawCuisineId,
    },
    address: row.address || '',
    localAddress: row.localAddress ?? row.local_address ?? null,
    lat: Number.isFinite(lat) ? lat : 0,
    lng: Number.isFinite(lng) ? lng : 0,
    halalStatus: safeStatus,
    certifier: {
      en: rawCertEn,
      id: rawCertId,
    },
    openingHours:
      row.openingHours || row.opening_hours || '11:00 - 21:00 (Daily)',
    hasPrayerRoom: Boolean(row.hasPrayerRoom ?? row.has_prayer_room),
    rating: Number(row.rating) || 5.0,
    reviewCount: row.reviewCount ?? row.review_count ?? 1,
    distanceKm:
      typeof row.distanceKm === 'number' && Number.isFinite(row.distanceKm)
        ? row.distanceKm
        : null,
  };
}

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
      <div style="${scale} transition: all 0.2s ease; filter: drop-shadow(0 3px 5px rgba(0,0,0,0.25));">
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

function MapController({ center, zoom, mobileView, onBoundsChange }) {
  const map = useMap();
  const lastTargetRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        map.invalidateSize();
        if (onBoundsChange && map.getBounds()?.isValid()) {
          onBoundsChange(map.getBounds().pad(0.25));
        }
      } catch (err) {
        console.error('Map invalidateSize error:', err);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [map, mobileView, onBoundsChange]);

  useEffect(() => {
    if (!center || !Array.isArray(center) || center.length < 2) return;
    const lat = Number(center[0]);
    const lng = Number(center[1]);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      (lat === 0 && lng === 0)
    ) {
      return;
    }

    const key = `${lat.toFixed(5)},${lng.toFixed(5)},${zoom}`;
    if (lastTargetRef.current === key) return;
    lastTargetRef.current = key;

    try {
      const currentCenter = map.getCenter();
      const dist = currentCenter
        ? currentCenter.distanceTo([lat, lng])
        : Infinity;
      const zoomDiff = Math.abs((map.getZoom() ?? zoom) - zoom);

      // Jika jarak sangat dekat & zoom sama, cukup setView tanpa animasi berat
      if (dist < 15 && zoomDiff < 0.2) {
        map.setView([lat, lng], zoom, { animate: false });
      } else {
        map.flyTo([lat, lng], zoom, { duration: 0.65 });
      }
    } catch (err) {
      console.error('Map navigation error:', err);
    }
  }, [center, zoom, map]);

  useEffect(() => {
    if (!onBoundsChange) return;
    const updateBounds = () => {
      const bounds = map.getBounds();
      if (bounds && bounds.isValid()) {
        onBoundsChange(bounds.pad(0.25));
      }
    };

    updateBounds();
    map.on('moveend', updateBounds);
    map.on('zoomend', updateBounds);

    return () => {
      map.off('moveend', updateBounds);
      map.off('zoomend', updateBounds);
    };
  }, [map, onBoundsChange]);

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

// Cache ikon pin agar tidak membuat ulang DOM/HTML icon berulang kali
const pinIconCache = new Map();
function getCachedPin(halalStatus, isSelected) {
  const key = `${halalStatus}__${isSelected ? 'selected' : 'normal'}`;
  if (!pinIconCache.has(key)) {
    pinIconCache.set(key, createCustomPin(halalStatus, isSelected));
  }
  return pinIconCache.get(key);
}

export default function App() {
  const [lang, setLang] = useState('en');
  const t = UI_TEXT[lang];

  const [currentPath, setCurrentPath] = useState(
    () => window.location.pathname || '/'
  );

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPath = useCallback((nextPath) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setCurrentPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Mode tampilan di HP: 'map' (Peta penuh + kartu mengambang) atau 'list' (Daftar penuh)
  const [mobileView, setMobileView] = useState('map');

  // State Autentikasi
  const [currentUser, setCurrentUser] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(isSupabaseConfigured);
  const [isAdmin, setIsAdmin] = useState(false);
  const [profileAvatarUrl, setProfileAvatarUrl] = useState('');
  const [profileFullName, setProfileFullName] = useState('');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isMyActivityOpen, setIsMyActivityOpen] = useState(false);
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  }, []);
  const [authReasonText, setAuthReasonText] = useState('');
  const pendingActionRef = useRef(null);

  const [restaurants, setRestaurants] = useState(() =>
    isSupabaseConfigured ? [] : RESTAURANTS_DATA
  );

  const getSavedStorageKey = (userId) =>
    userId ? `halalfinder_saved_${userId}` : 'halalfinder_saved_ids';

  const [savedIds, setSavedIds] = useState([]);
  const savedIdSet = useMemo(() => new Set(savedIds), [savedIds]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCountry, setSelectedCountry] = useState('all');
  const [selectedCity, setSelectedCity] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [onlyPrayerRoom, setOnlyPrayerRoom] = useState(false);
  const [onlySaved, setOnlySaved] = useState(false);
  const [onlyOpenNow, setOnlyOpenNow] = useState(false);
  const [onlyAlcoholFree, setOnlyAlcoholFree] = useState(false);
  const [onlyVegFriendly, setOnlyVegFriendly] = useState(false);
  const [onlyLateNight, setOnlyLateNight] = useState(false);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [filtersPopoverPos, setFiltersPopoverPos] = useState({
    top: 0,
    left: 0,
  });
  const filtersButtonRef = useRef(null);
  const filtersPopoverRef = useRef(null);
  const [nowDate, setNowDate] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNowDate(new Date()), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!isFiltersOpen) return;

    const updatePos = () => {
      if (!filtersButtonRef.current) return;
      const rect = filtersButtonRef.current.getBoundingClientRect();
      setFiltersPopoverPos({
        top: rect.bottom + 6,
        left: Math.max(8, Math.min(rect.left, window.innerWidth - 268)),
      });
    };

    updatePos();

    const handlePointerDown = (e) => {
      if (
        filtersButtonRef.current?.contains(e.target) ||
        filtersPopoverRef.current?.contains(e.target)
      ) {
        return;
      }
      setIsFiltersOpen(false);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsFiltersOpen(false);
    };

    window.addEventListener('resize', updatePos);
    window.addEventListener('scroll', updatePos, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePos);
      window.removeEventListener('scroll', updatePos, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFiltersOpen]);

  const [userLocation, setUserLocation] = useState(null);
  const [locatingUser, setLocatingUser] = useState(false);

  const [activeResto, setActiveResto] = useState(null);
  const [detailModalResto, setDetailModalResto] = useState(null);
  const [sharedLinkCopied, setSharedLinkCopied] = useState(false);
  const [copiedAddr, setCopiedAddr] = useState(false);
  const [isDietaryOpen, setIsDietaryOpen] = useState(false);
  const [certErrorId, setCertErrorId] = useState(null);

  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [claimTargetResto, setClaimTargetResto] = useState(null);
  const [lastSpotCount, setLastSpotCount] = useState(() => readLastSpotCount());
  const [isSyncingSpots, setIsSyncingSpots] = useState(isSupabaseConfigured);
  const spotsLoadedFromNetworkRef = useRef(false);
  const hasIDBCacheRef = useRef(false);
  const [detailExtras, setDetailExtras] = useState({});
  const [mapBounds, setMapBounds] = useState(null);

  const hasHandledDeepLink = useRef(false);

  const [mapView, setMapView] = useState({
    center: [35.6895, 138.5],
    zoom: 6,
  });

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        setCurrentUser(session?.user ?? null);
        setIsCheckingAuth(false);
      })
      .catch(() => {
        setIsCheckingAuth(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const loggedInUser = session?.user ?? null;
      setCurrentUser(loggedInUser);
      setIsCheckingAuth(false);
      if (!loggedInUser) {
        setIsAdmin(false);
        setProfileAvatarUrl('');
        setProfileFullName('');
        setSavedIds([]);
        setOnlySaved(false);
      }

      if (loggedInUser && pendingActionRef.current) {
        const actionToRun = pendingActionRef.current;
        pendingActionRef.current = null;
        actionToRun();
      }
    });

    return () => subscription.unsubscribe();
  }, []);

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
    setIsAdmin(false);
    setProfileAvatarUrl('');
    setProfileFullName('');
    setSavedIds([]);
    setOnlySaved(false);
  };

  // Cek apakah akun yang login memiliki role 'admin' & profil kustom di tabel profiles
  useEffect(() => {
    if (!isSupabaseConfigured || !currentUser) return;

    let isMounted = true;
    const storageKey = getSavedStorageKey(currentUser.id);
    let localSaved = [];
    try {
      const raw = localStorage.getItem(storageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) localSaved = parsed;
    } catch {
      localSaved = [];
    }

    const syncTimer = setTimeout(() => {
      if (isMounted) setSavedIds(localSaved);
    }, 0);

    supabase
      .from('profiles')
      .select('role, avatar_url, full_name')
      .eq('id', currentUser.id)
      .single()
      .then(({ data }) => {
        if (isMounted) {
          setIsAdmin(data?.role === 'admin');
          setProfileAvatarUrl(data?.avatar_url || '');
          setProfileFullName(data?.full_name || '');
        }
      });

    // Sinkronkan saved_spot_ids lewat RPC privat (Phase 2 RLS)
    supabase
      .rpc('get_my_saved_spots')
      .then(({ data, error }) => {
        if (!isMounted || error || !Array.isArray(data)) return;
        const merged = Array.from(
          new Set([...localSaved, ...data.saved_spot_ids])
        );
        setSavedIds(merged);
        try {
          localStorage.setItem(storageKey, JSON.stringify(merged));
        } catch {
          // Abaikan
        }
      });

    return () => {
      isMounted = false;
      clearTimeout(syncTimer);
    };
  }, [currentUser]);

  const loadFromSupabase = useCallback(async () => {
    if (!isSupabaseConfigured) return;

    const PAGE_SIZE = 1000;
    const SELECT_COLUMNS =
      'id, user_id, name, country, city, area, cuisine_en, cuisine_id, address, local_address, lat, lng, halal_status, certifier, opening_hours, has_prayer_room, rating, review_count';

    if (!hasIDBCacheRef.current && !spotsLoadedFromNetworkRef.current) {
      setIsSyncingSpots(true);
    }
    try {
      const {
        data: firstBatch,
        error: firstError,
        count,
      } = await supabase
        .from('restaurants')
        .select(SELECT_COLUMNS, { count: 'exact' })
        .eq('is_approved', true)
        .order('created_at', { ascending: false })
        .range(0, PAGE_SIZE - 1);

      if (firstError) throw firstError;

      let allRows = firstBatch || [];
      const totalRows = count ?? allRows.length;

      if (totalRows > PAGE_SIZE) {
        const remainingPromises = [];
        for (let from = PAGE_SIZE; from < totalRows; from += PAGE_SIZE) {
          remainingPromises.push(
            supabase
              .from('restaurants')
              .select(SELECT_COLUMNS)
              .eq('is_approved', true)
              .order('created_at', { ascending: false })
              .range(from, from + PAGE_SIZE - 1)
          );
        }

        const results = await Promise.all(remainingPromises);
        for (const res of results) {
          if (res.error) throw res.error;
          if (res.data?.length) {
            allRows = allRows.concat(res.data);
          }
        }
      }

      const seenIds = new Map();
      for (const row of allRows) {
        if (!row?.id || seenIds.has(row.id)) continue;
        seenIds.set(row.id, normalizeSupabaseSpot(row));
      }

      const finalMergedSpots = Array.from(seenIds.values());
      if (finalMergedSpots.length > 0) {
        spotsLoadedFromNetworkRef.current = true;
        setRestaurants(finalMergedSpots);
        setLastSpotCount(finalMergedSpots.length);
        writeSpotsToIDB(finalMergedSpots);
      } else if (!hasIDBCacheRef.current) {
        setRestaurants(RESTAURANTS_DATA);
      }
    } catch (err) {
      console.warn('Failed to load restaurants from Supabase:', err);
      if (!hasIDBCacheRef.current && !spotsLoadedFromNetworkRef.current) {
        setRestaurants((prev) => (prev.length > 0 ? prev : RESTAURANTS_DATA));
      }
    } finally {
      setIsSyncingSpots(false);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;

    clearLegacySpotsLocalStorage();

    readSpotsFromIDB().then((cachedSpots) => {
      if (!active || spotsLoadedFromNetworkRef.current) return;
      if (cachedSpots && cachedSpots.length > 0) {
        hasIDBCacheRef.current = true;
        setRestaurants(cachedSpots);
        setLastSpotCount(cachedSpots.length);
        setIsSyncingSpots(false);
      }
    });

    const id = setTimeout(() => {
      loadFromSupabase();
    }, 0);
    return () => {
      active = false;
      clearTimeout(id);
    };
  }, [loadFromSupabase]);

  // Muat kolom detail berat (catatan verifikasi & foto sertifikat) hanya saat modal detail dibuka
  useEffect(() => {
    if (!detailModalResto || !isSupabaseConfigured) return;
    if (
      detailModalResto.verificationNote ||
      detailExtras[detailModalResto.id]
    ) {
      return;
    }

    let active = true;
    supabase
      .from('restaurants')
      .select('verification_note_en, verification_note_id, certificate_url')
      .eq('id', detailModalResto.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!active || !data) return;
        setDetailExtras((prev) => ({
          ...prev,
          [detailModalResto.id]: {
            verificationNote: {
              en: data.verification_note_en || '',
              id: data.verification_note_id || data.verification_note_en || '',
            },
            certificateUrl: data.certificate_url || null,
          },
        }));
      });

    return () => {
      active = false;
    };
  }, [detailModalResto, detailExtras]);

  useEffect(() => {
    if (hasHandledDeepLink.current || restaurants.length === 0) return;

    const params = new URLSearchParams(window.location.search);
    const spotId = params.get('spot');
    if (!spotId) {
      hasHandledDeepLink.current = true;
      return;
    }

    const target = restaurants.find((r) => String(r.id) === spotId);
    if (target) {
      hasHandledDeepLink.current = true;
      const id = setTimeout(() => {
        setSelectedCountry('all');
        setSelectedCity('all');
        setMobileView('map');
        setActiveResto(target);
        setMapView({ center: [target.lat, target.lng], zoom: 16 });
        setDetailModalResto(target);

        params.delete('spot');
        const cleanSearch = params.toString();
        const cleanUrl = `${window.location.pathname}${
          cleanSearch ? `?${cleanSearch}` : ''
        }${window.location.hash}`;
        window.history.replaceState({}, '', cleanUrl);
      }, 0);
      return () => clearTimeout(id);
    }
  }, [restaurants]);

  const toggleSaveOffline = (restoId) => {
    requireAuth(
      async () => {
        let uid = currentUser?.id;
        if (!uid && isSupabaseConfigured) {
          const { data } = await supabase.auth.getUser();
          uid = data?.user?.id;
        }
        const storageKey = getSavedStorageKey(uid);
        setSavedIds((prev) => {
          const next = prev.includes(restoId)
            ? prev.filter((id) => id !== restoId)
            : [...prev, restoId];
          try {
            localStorage.setItem(storageKey, JSON.stringify(next));
          } catch {
            // Abaikan
          }
          if (uid && isSupabaseConfigured) {
            supabase
              .from('profiles')
              .update({ saved_spot_ids: next })
              .eq('id', uid)
              .then(
                () => {},
                () => {}
              );
          }
          return next;
        });
      },
      lang === 'id'
        ? 'Masuk sebentar untuk menyimpan restoran favorit ke akunmu.'
        : 'Sign in briefly to save favorite spots to your account.'
    );
  };

  const handleFindNearMe = () => {
    if (!navigator.geolocation) {
      showToast(t.gpsErrorMsg, 'error');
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
      (err) => {
        const isId = lang === 'id';
        let msg;
        if (err?.code === 1) {
          msg = isId
            ? 'Izin lokasi ditolak. Aktifkan izin lokasi di pengaturan perangkat atau aplikasi.'
            : 'Location permission denied. Please allow location access in your device or app settings.';
        } else if (err?.code === 3) {
          msg = isId
            ? 'Waktu pencarian lokasi habis. Pastikan GPS aktif lalu coba lagi.'
            : 'Location request timed out. Please make sure GPS is on and try again.';
        } else {
          msg = isId
            ? 'Tidak dapat mengambil lokasimu saat ini. Pastikan GPS aktif lalu coba lagi.'
            : 'Unable to get your location right now. Please check your GPS and try again.';
        }
        showToast(msg, 'error');
        setLocatingUser(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  };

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

        const matchesPrayerRoom = !onlyPrayerRoom || resto.hasPrayerRoom;
        const matchesSaved = !onlySaved || savedIdSet.has(resto.id);
        const matchesAlc = !onlyAlcoholFree || matchesAlcoholFree(resto);
        const matchesVeg = !onlyVegFriendly || matchesVegetarianFriendly(resto);
        const matchesLate = !onlyLateNight || isLateNightOr24H(resto.openingHours);

        if (
          !matchesSearch ||
          !matchesCountry ||
          !matchesCity ||
          !matchesStatus ||
          !matchesPrayerRoom ||
          !matchesSaved ||
          !matchesAlc ||
          !matchesVeg ||
          !matchesLate
        ) {
          return false;
        }

        if (onlyOpenNow) {
          return getOpenStatus(resto.openingHours, resto, nowDate).status === 'open';
        }

        return true;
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
    onlyPrayerRoom,
    onlySaved,
    onlyOpenNow,
    onlyAlcoholFree,
    onlyVegFriendly,
    onlyLateNight,
    nowDate,
    savedIdSet,
    userLocation,
  ]);

  // Paginasi bertahap daftar restoran di sidebar (reset otomatis ke 30 saat filter berubah)
  const filterKey = `${searchQuery}|${selectedCountry}|${selectedCity}|${statusFilter}|${onlyPrayerRoom}|${onlySaved}|${onlyOpenNow}|${onlyAlcoholFree}|${onlyVegFriendly}|${onlyLateNight}`;
  const [listPagination, setListPagination] = useState({
    key: filterKey,
    limit: 30,
  });
  const visibleListLimit =
    listPagination.key === filterKey ? listPagination.limit : 30;
  const visibleListRestaurants = useMemo(
    () => filteredRestaurants.slice(0, visibleListLimit),
    [filteredRestaurants, visibleListLimit]
  );

  // Hanya render marker yang berada di dalam area pandangan peta (+ pin yang sedang dipilih)
  const visibleMapRestaurants = useMemo(() => {
    const selectedId = activeResto?.id || detailModalResto?.id;

    if (!mapBounds) {
      const initial = filteredRestaurants.slice(0, 200);
      if (
        selectedId &&
        !initial.some((r) => String(r.id) === String(selectedId))
      ) {
        const selectedSpot = filteredRestaurants.find(
          (r) => String(r.id) === String(selectedId)
        );
        if (selectedSpot) return [selectedSpot, ...initial.slice(0, 199)];
      }
      return initial;
    }

    const inBounds = filteredRestaurants.filter((resto) => {
      if (selectedId && String(resto.id) === String(selectedId)) return true;
      const lat = Number(resto.lat);
      const lng = Number(resto.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
      return mapBounds.contains([lat, lng]);
    });

    if (inBounds.length <= 200) return inBounds;

    const sliced = inBounds.slice(0, 200);
    if (
      selectedId &&
      !sliced.some((r) => String(r.id) === String(selectedId))
    ) {
      const selectedSpot = inBounds.find(
        (r) => String(r.id) === String(selectedId)
      );
      if (selectedSpot) return [selectedSpot, ...sliced.slice(0, 199)];
    }
    return sliced;
  }, [filteredRestaurants, mapBounds, activeResto?.id, detailModalResto?.id]);

  const handleRestoSelect = (resto, targetZoom = 15) => {
    if (!resto) return;
    const lat = Number(resto.lat ?? resto.latitude);
    const lng = Number(resto.lng ?? resto.longitude);

    setActiveResto(resto);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      (lat !== 0 || lng !== 0)
    ) {
      setMapView({ center: [lat, lng], zoom: targetZoom });
    }
    setMobileView('map');
  };

  const handleFocusSpotFromActivity = (spot) => {
    if (!spot) return;
    const spotName = (spot.name || '').trim().toLowerCase();
    const spotCity = (spot.city || '').trim().toLowerCase();

    const found =
      restaurants.find((r) => String(r.id) === String(spot.id)) ||
      (spotName
        ? restaurants.find(
            (r) =>
              (r.name || '').trim().toLowerCase() === spotName &&
              (!spotCity || (r.city || '').trim().toLowerCase() === spotCity)
          )
        : null);

    const normalized = normalizeSupabaseSpot(found || spot);
    if (!normalized) return;

    const targetWithDistance = {
      ...normalized,
      distanceKm: userLocation
        ? calculateDistanceKm(
            userLocation.lat,
            userLocation.lng,
            normalized.lat,
            normalized.lng
          )
        : normalized.distanceKm ?? null,
    };

    const isVisibleInFilters = filteredRestaurants.some(
      (r) => String(r.id) === String(targetWithDistance.id)
    );
    if (!isVisibleInFilters) {
      setStatusFilter('all');
      setOnlyPrayerRoom(false);
      setOnlySaved(false);
      setOnlyOpenNow(false);
      setOnlyAlcoholFree(false);
      setOnlyVegFriendly(false);
      setOnlyLateNight(false);
      setSelectedCountry('all');
      setSelectedCity('all');
      setSearchQuery('');
    }

    setIsMyActivityOpen(false);
    handleRestoSelect(targetWithDistance, 16);
    setDetailModalResto(targetWithDistance);
  };

  const handleShareResto = async (resto) => {
    const isId = lang === 'id';
    const shareUrl = `${window.location.origin}/?spot=${encodeURIComponent(
      resto.id
    )}`;

    const statusText =
      HALAL_STATUS_CONFIG[resto.halalStatus]?.label[lang] || 'Halal';
    const extras = [];
    if (resto.hasPrayerRoom) {
      extras.push(isId ? 'ada musala' : 'prayer room available');
    }

    const shareText = isId
      ? `Rekomendasi kuliner halal di ${resto.area}, ${resto.city}: ${resto.name} (${statusText}${
          extras.length ? ` • ${extras.join(' • ')}` : ''
        }). Cek lokasi & bukti halalnya di Halal Finder:`
      : `Halal spot in ${resto.area}, ${resto.city}: ${resto.name} (${statusText}${
          extras.length ? ` • ${extras.join(' • ')}` : ''
        }). Check location & halal proof on Halal Finder:`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `${resto.name} — Halal Finder`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setSharedLinkCopied(true);
      setTimeout(() => setSharedLinkCopied(false), 2500);
    } catch {
      window.prompt(
        isId ? 'Salin tautan restoran ini:' : 'Copy this restaurant link:',
        shareUrl
      );
    }
  };

  const handleCopyAddress = async (resto) => {
    const textToCopy = resto?.localAddress || resto?.address || '';
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedAddr(true);
      setTimeout(() => setCopiedAddr(false), 2000);
    } catch {
      // ignore
    }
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
    profileFullName ||
    currentUser?.user_metadata?.full_name ||
    currentUser?.email?.split('@')[0] ||
    'User';

  const extraFilterCount =
    (onlyAlcoholFree ? 1 : 0) +
    (onlyVegFriendly ? 1 : 0) +
    (onlyLateNight ? 1 : 0);

  const hasActiveFilters =
    statusFilter !== 'all' ||
    onlyPrayerRoom ||
    onlySaved ||
    onlyOpenNow ||
    extraFilterCount > 0 ||
    selectedCountry !== 'all' ||
    selectedCity !== 'all' ||
    Boolean(searchQuery);

  const resetAllFilters = () => {
    setStatusFilter('all');
    setOnlyPrayerRoom(false);
    setOnlySaved(false);
    setOnlyOpenNow(false);
    setOnlyAlcoholFree(false);
    setOnlyVegFriendly(false);
    setOnlyLateNight(false);
    setSelectedCountry('all');
    setSelectedCity('all');
    setActiveResto(null);
    setSearchQuery('');
  };

  // Kartu pratinjau mengambang di HP hanya muncul saat pin / restoran dipilih
  const mobilePreviewResto =
    activeResto && filteredRestaurants.some((r) => r.id === activeResto.id)
      ? activeResto
      : null;

  const anyModalOpen =
    isSubmitModalOpen ||
    isAdminModalOpen ||
    isAuthModalOpen ||
    isMyActivityOpen ||
    isLeaderboardOpen ||
    isDietaryOpen ||
    Boolean(claimTargetResto) ||
    Boolean(detailModalResto);

  const normalizedRoutePath = (currentPath || '/')
    .toLowerCase()
    .replace(/\/+$/, '');
  const isLegalRoute = [
    '/privacy',
    '/privacy-policy',
    '/terms',
    '/delete-account',
  ].includes(normalizedRoutePath);

  if (isLegalRoute) {
    return (
      <LegalPages
        path={currentPath}
        lang={lang}
        onToggleLang={() => setLang(lang === 'en' ? 'id' : 'en')}
        onNavigate={navigateToPath}
      />
    );
  }

  return (
    <div className="fixed inset-0 h-dvh w-full overflow-hidden flex flex-col bg-slate-50 text-slate-800">
      {/* TOAST NOTIFIKASI MODERN */}
      {toast && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[1300] w-[92%] max-w-md">
          <div
            className={`px-4 py-3 rounded-2xl shadow-xl border text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 ${
              toast.type === 'error'
                ? 'bg-rose-600 text-white border-rose-500'
                : 'bg-slate-900 text-white border-slate-700'
            }`}
          >
            <span>{toast.message}</span>
            <button
              onClick={() => setToast(null)}
              className="text-white/70 hover:text-white text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* HEADER RINGKAS & RESPONSIF */}
      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200/90 px-3.5 sm:px-5 py-2.5 z-[500] shadow-2xs shrink-0">
        <div className="w-full flex flex-col gap-2">
          {/* Baris 1: Brand Ringkas + Tombol Aksi Utama (Selalu Terlihat Utuh di HP) */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 shrink-0">
              <img
                src="/logo.png"
                alt="Halal Finder Logo"
                className="w-9 h-9 object-contain shrink-0"
              />
              <div className="min-w-0">
                <h1 className="font-extrabold text-sm sm:text-base tracking-tight text-slate-900 truncate">
                  Halal Finder
                </h1>
                <p className="hidden sm:block text-[11px] text-slate-500 truncate">
                  {t.subtitle}
                </p>
              </div>
            </div>

            {/* Tombol Aksi Kanan: Bahasa + Tambah + Login/Profil + Admin */}
            <div className="flex items-center gap-1.5 shrink-0">
              {/* Toggle Bahasa Ringkas */}
              <button
                onClick={() => setLang(lang === 'en' ? 'id' : 'en')}
                className="px-2 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition cursor-pointer"
                title="Switch Language (EN / ID)"
              >
                {lang.toUpperCase()}
              </button>

              {/* Tombol Leaderboard Kontributor */}
              <button
                type="button"
                onClick={() => setIsLeaderboardOpen(true)}
                title={
                  lang === 'id'
                    ? 'Papan Kontributor Teratas'
                    : 'Top Contributors'
                }
                className="h-8 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-1 transition cursor-pointer shrink-0"
              >
                <Trophy className="w-3.5 h-3.5 text-amber-600" />
                <span className="hidden sm:inline">Top</span>
              </button>

              {/* Tombol Tambah Tempat */}
              <button
                onClick={() =>
                  requireAuth(
                    () => setIsSubmitModalOpen(true),
                    lang === 'id'
                      ? 'Masuk sebentar untuk menambahkan restoran halal baru.'
                      : 'Sign in briefly to submit a new halal restaurant.'
                  )
                }
                className="px-2.5 sm:px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-semibold flex items-center gap-1 shadow-2xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="sm:hidden">
                  {lang === 'id' ? 'Tambah' : 'Add'}
                </span>
                <span className="hidden sm:inline">{t.submitSpotBtn}</span>
              </button>

              {/* Tombol Sign In / Profil Akun */}
              {isCheckingAuth ? (
                <div
                  aria-hidden="true"
                  className="h-7 w-16 rounded-lg bg-slate-200/80 animate-pulse"
                />
              ) : currentUser ? (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setIsMyActivityOpen(true)}
                    title={lang === 'id' ? 'Lihat Kontribusiku' : 'View My Activity'}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold transition cursor-pointer"
                  >
                    {(profileAvatarUrl || currentUser.user_metadata?.avatar_url) ? (
                      <img
                        src={profileAvatarUrl || currentUser.user_metadata?.avatar_url}
                        alt={userDisplayName}
                        className="w-4 h-4 rounded-full object-cover"
                      />
                    ) : (
                      <span className="w-4 h-4 rounded-full bg-emerald-600 text-white text-[10px] flex items-center justify-center uppercase">
                        {userDisplayName.charAt(0)}
                      </span>
                    )}
                    <span className="hidden sm:inline max-w-[85px] truncate">
                      {userDisplayName}
                    </span>
                  </button>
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
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-slate-500" />
                  <span>{lang === 'id' ? 'Masuk' : 'Sign In'}</span>
                </button>
              )}

              {/* Tombol Admin (Hanya tampil jika role === 'admin') */}
              {currentUser && isAdmin && (
                <button
                  onClick={() => setIsAdminModalOpen(true)}
                  className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                  title={t.adminTitle}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{t.adminBtn}</span>
                </button>
              )}
            </div>
          </div>

          {/* Baris 2: Pencarian Terpadu + Near Me + Chip Filter Horizontal Halus */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            {/* Search Box + Near Me terintegrasi */}
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full pl-8 pr-7 py-1.5 text-xs sm:text-sm bg-slate-100/90 border border-slate-200/70 focus:bg-white focus:border-emerald-500 rounded-xl outline-none transition"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                onClick={handleFindNearMe}
                disabled={locatingUser}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0 border transition cursor-pointer ${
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
                <span>{locatingUser ? '...' : t.nearMeBtn}</span>
              </button>
            </div>

            {/* Deretan Chip Filter Horizontal (Tanpa Scrollbar Kasar) */}
            <div className="flex items-center gap-1.5 overflow-x-auto sm:overflow-visible no-scrollbar pb-0.5">
              {/* Dropdown Negara */}
              <FilterSelect
                value={selectedCountry}
                onChange={handleCountryChange}
                options={availableCountries}
                allLabel={t.allCountries || 'All Countries'}
                allValue="all"
                icon={Globe}
              />

              {/* Dropdown Kota */}
              <FilterSelect
                value={selectedCity}
                onChange={handleCityChange}
                options={availableCities}
                allLabel={t.allCities || 'All Cities'}
                allValue="all"
                icon={MapPin}
              />

              {/* Chip Status Kehalalan */}
              {Object.entries(HALAL_STATUS_CONFIG).map(([key, cfg]) => {
                const active = statusFilter === key;
                return (
                  <button
                    key={key}
                    onClick={() => setStatusFilter(active ? 'all' : key)}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${cfg.dotColor}`} />
                    {cfg.shortLabel[lang]}
                  </button>
                );
              })}

              {/* Chip Open Now */}
              <button
                type="button"
                onClick={() => setOnlyOpenNow(!onlyOpenNow)}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                  onlyOpenNow
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    onlyOpenNow ? 'bg-white' : 'bg-emerald-500'
                  }`}
                />
                <span>{lang === 'id' ? 'Buka Sekarang' : 'Open Now'}</span>
              </button>

              {/* Chip Filters Popover */}
              <button
                ref={filtersButtonRef}
                type="button"
                onClick={() => setIsFiltersOpen((prev) => !prev)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                  extraFilterCount > 0 || isFiltersOpen
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>
                  {extraFilterCount > 0
                    ? `${lang === 'id' ? 'Filter' : 'Filters'} (${extraFilterCount})`
                    : lang === 'id'
                    ? 'Filter'
                    : 'Filters'}
                </span>
              </button>

              {isFiltersOpen &&
                createPortal(
                  <div
                    ref={filtersPopoverRef}
                    style={{
                      position: 'fixed',
                      top: filtersPopoverPos.top,
                      left: filtersPopoverPos.left,
                      width: 256,
                    }}
                    className="z-[1200] rounded-2xl bg-white border border-slate-200 shadow-2xl p-3 space-y-2.5"
                  >
                    <div className="flex items-center justify-between pb-1.5 border-b border-slate-100">
                      <span className="text-xs font-extrabold text-slate-800">
                        {lang === 'id' ? 'Filter Tambahan' : 'Extra Filters'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsFiltersOpen(false)}
                        className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <label className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer py-0.5">
                      <span className="font-medium">
                        {lang === 'id' ? 'Bebas Alkohol' : 'Alcohol-Free'}
                      </span>
                      <input
                        type="checkbox"
                        checked={onlyAlcoholFree}
                        onChange={(e) => setOnlyAlcoholFree(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer py-0.5">
                      <span className="font-medium">
                        {lang === 'id'
                          ? 'Ramah Vegetarian / Vegan'
                          : 'Vegetarian / Vegan Friendly'}
                      </span>
                      <input
                        type="checkbox"
                        checked={onlyVegFriendly}
                        onChange={(e) => setOnlyVegFriendly(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                    </label>

                    <label className="flex items-center justify-between gap-2 text-xs text-slate-700 cursor-pointer py-0.5">
                      <span className="font-medium">
                        {lang === 'id'
                          ? 'Larut Malam / 24 Jam'
                          : 'Open Late / 24 Hours'}
                      </span>
                      <input
                        type="checkbox"
                        checked={onlyLateNight}
                        onChange={(e) => setOnlyLateNight(e.target.checked)}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                    </label>

                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setOnlyAlcoholFree(false);
                          setOnlyVegFriendly(false);
                          setOnlyLateNight(false);
                        }}
                        className="text-[11px] font-bold text-slate-500 hover:text-emerald-700 cursor-pointer"
                      >
                        {lang === 'id' ? 'Reset Filter' : 'Reset Filters'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsFiltersOpen(false)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                      >
                        {lang === 'id' ? 'Terapkan' : 'Done'}
                      </button>
                    </div>
                  </div>,
                  document.body
                )}

              {/* Chip Musala */}
              <button
                onClick={() => setOnlyPrayerRoom(!onlyPrayerRoom)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                  onlyPrayerRoom
                    ? 'bg-teal-700 text-white border-teal-700'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.hasPrayerRoom}
              </button>

              {/* Chip Tersimpan Offline */}
              <button
                onClick={() => setOnlySaved(!onlySaved)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition cursor-pointer shrink-0 ${
                  onlySaved
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Bookmark className="w-3 h-3" />
                <span className="hidden sm:inline">{t.savedTab}</span>
                <span>({savedIds.length})</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* KONTEN UTAMA: RESPONSIF PENUH DI HP & SPLIT DI DESKTOP */}
      <main className="relative flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* SIDEBAR DAFTAR RESTORAN (Tampil penuh saat mobileView === 'list', selalu tampil di md:) */}
        <section
          className={`${
            mobileView === 'list' ? 'flex' : 'hidden'
          } md:flex w-full md:w-[410px] lg:w-[440px] h-full min-h-0 bg-white md:border-r border-slate-200 flex-col overflow-hidden z-10`}
        >
          <div className="px-4 py-2 bg-slate-50/90 border-b border-slate-200/80 flex items-center justify-between shrink-0">
            <span className="text-xs font-semibold text-slate-600">
              {isSyncingSpots && restaurants.length === 0
                ? lastSpotCount && !hasActiveFilters
                  ? t.showingCount(lastSpotCount)
                  : lang === 'id'
                    ? 'Memuat daftar tempat halal...'
                    : 'Loading halal dining spots...'
                : t.showingCount(filteredRestaurants.length)}
            </span>
            {hasActiveFilters && (
              <button
                onClick={resetAllFilters}
                className="text-xs text-emerald-700 hover:underline font-semibold cursor-pointer"
              >
                {t.resetFilter}
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-3 pb-20 md:pb-4 space-y-2.5">
            {filteredRestaurants.length === 0 ? (
              <div className="text-center py-14 px-4">
                <p className="text-sm font-semibold text-slate-700">
                  {t.emptyTitle}
                </p>
                <p className="text-xs text-slate-500 mt-1">{t.emptyDesc}</p>
              </div>
            ) : (
              <>
                {visibleListRestaurants.map((resto) => {
                  const statusCfg = HALAL_STATUS_CONFIG[resto.halalStatus];
                  const isSelected = activeResto?.id === resto.id;
                  const isSaved = savedIdSet.has(resto.id);
                  const openInfo = getOpenStatus(
                    resto.openingHours,
                    resto,
                    nowDate
                  );

                  return (
                    <div
                      key={resto.id}
                      onClick={() => handleRestoSelect(resto)}
                      className={`p-3.5 rounded-2xl border transition cursor-pointer ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/40 shadow-sm'
                          : 'border-slate-200/90 bg-white hover:border-slate-300 hover:shadow-xs'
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

                          {openInfo.status !== 'unknown' && (
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${
                                openInfo.status === 'open'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-rose-50 text-rose-700 border-rose-200'
                              }`}
                            >
                              {lang === 'id'
                                ? openInfo.labelId
                                : openInfo.labelEn}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <div className="flex items-center gap-1 text-xs font-bold text-slate-700">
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

                      <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" />
                            {(resto.openingHours || '11:00 - 21:00').split(',')[0]}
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
                          className="font-bold text-emerald-700 hover:text-emerald-800 cursor-pointer"
                        >
                          {t.detailsBtn}
                        </button>
                      </div>
                    </div>
                  );
                })}

                {filteredRestaurants.length > visibleListLimit && (
                  <button
                    type="button"
                    onClick={() =>
                      setListPagination({
                        key: filterKey,
                        limit: visibleListLimit + 30,
                      })
                    }
                    className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
                  >
                    {lang === 'id'
                      ? `Tampilkan 30 tempat berikutnya (${filteredRestaurants.length - visibleListLimit} tersisa)`
                      : `Show 30 more (${filteredRestaurants.length - visibleListLimit} remaining)`}
                  </button>
                )}

                {/* Tautan Legal & Kepatuhan */}
                <div className="pt-3 pb-1 flex items-center justify-center gap-2 text-[11px] text-slate-400 flex-wrap">
                  <button
                    type="button"
                    onClick={() => navigateToPath('/privacy')}
                    className="hover:text-emerald-700 hover:underline cursor-pointer"
                  >
                    {lang === 'id' ? 'Privasi' : 'Privacy Policy'}
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => navigateToPath('/terms')}
                    className="hover:text-emerald-700 hover:underline cursor-pointer"
                  >
                    {lang === 'id' ? 'Ketentuan' : 'Terms'}
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={() => navigateToPath('/delete-account')}
                    className="hover:text-rose-600 hover:underline cursor-pointer"
                  >
                    {lang === 'id' ? 'Hapus Akun' : 'Delete Account'}
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {/* PANEL PETA INTERAKTIF (Tampil penuh saat mobileView === 'map', selalu tampil di md:) */}
        <section
          className={`${
            mobileView === 'map' ? 'flex' : 'hidden'
          } md:flex flex-1 h-full min-h-0 relative z-10 overflow-hidden`}
        >
          <MapContainer
            center={mapView.center}
            zoom={mapView.zoom}
            preferCanvas={true}
            className="w-full h-full"
          >
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            <MapController
              center={mapView.center}
              zoom={mapView.zoom}
              mobileView={mobileView}
              onBoundsChange={setMapBounds}
            />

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

            {visibleMapRestaurants.map((resto) => {
              const statusCfg = HALAL_STATUS_CONFIG[resto.halalStatus];
              const isSelected = activeResto?.id === resto.id;
              return (
                <Marker
                  key={resto.id}
                  position={[resto.lat, resto.lng]}
                  icon={getCachedPin(resto.halalStatus, isSelected)}
                  eventHandlers={{
                    click: () => setActiveResto(resto),
                  }}
                >
                  <Popup>
                    <div className="min-w-[210px]">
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

          {/* Legenda Warna Pin Mengambang (Desktop) */}
          <div className="hidden md:flex items-center gap-3 bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-xl shadow-md border border-slate-200/80 absolute bottom-5 left-5 z-[1000] text-xs">
            {Object.entries(HALAL_STATUS_CONFIG).map(([key, cfg]) => (
              <div key={key} className="flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-full ${cfg.dotColor}`} />
                <span className="font-medium text-slate-700">
                  {cfg.shortLabel[lang]}
                </span>
              </div>
            ))}
          </div>

          {/* KARTU PRATINJAU MENGAMBANG DI HP (Gaya Google Maps) */}
          {mobilePreviewResto && (
            <div className="md:hidden fixed inset-x-3 bottom-3 z-[440] pb-[env(safe-area-inset-bottom)]">
              <div
                onClick={() => setDetailModalResto(mobilePreviewResto)}
                className="bg-white/95 backdrop-blur-md rounded-2xl p-3.5 shadow-xl border border-slate-200/90 active:scale-[0.99] transition cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 mb-1">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          HALAL_STATUS_CONFIG[mobilePreviewResto.halalStatus]
                            .badgeBg
                        }`}
                      >
                        {renderStatusIcon(mobilePreviewResto.halalStatus)}
                        {
                          HALAL_STATUS_CONFIG[mobilePreviewResto.halalStatus]
                            .shortLabel[lang]
                        }
                      </span>
                      {mobilePreviewResto.distanceKm !== null && (
                        <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded">
                          {formatDistance(mobilePreviewResto.distanceKm)}
                        </span>
                      )}
                    </div>
                    <h3 className="font-bold text-sm text-slate-900 truncate">
                      {mobilePreviewResto.name}
                    </h3>
                    <p className="text-[11px] text-slate-500 truncate">
                      {mobilePreviewResto.cuisine[lang]} •{' '}
                      {mobilePreviewResto.area}, {mobilePreviewResto.city}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    <div className="flex items-center gap-0.5 text-xs font-bold text-slate-800">
                      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      <span>{mobilePreviewResto.rating}</span>
                    </div>
                    <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-emerald-700">
                      Detail
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* TOMBOL MENGAMBANG GANTI MODE MAP / LIST DI HP */}
        {!anyModalOpen && (
          <div
            className={`md:hidden fixed left-1/2 -translate-x-1/2 z-[450] transition-all ${
              mobileView === 'map' && mobilePreviewResto
                ? 'bottom-[116px]'
                : 'bottom-4'
            }`}
          >
            <button
              onClick={() =>
                setMobileView(mobileView === 'map' ? 'list' : 'map')
              }
              className="px-4 py-2 rounded-full bg-slate-900/95 backdrop-blur-md text-white text-xs font-bold shadow-lg border border-slate-700/60 flex items-center gap-2 active:scale-95 transition cursor-pointer"
            >
              {mobileView === 'map' ? (
                <>
                  <List className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {isSyncingSpots && restaurants.length === 0
                      ? lastSpotCount && !hasActiveFilters
                        ? lang === 'id'
                          ? `Lihat Daftar (${lastSpotCount})`
                          : `Show List (${lastSpotCount})`
                        : lang === 'id'
                          ? 'Memuat Daftar...'
                          : 'Loading List...'
                      : lang === 'id'
                        ? `Lihat Daftar (${filteredRestaurants.length})`
                        : `Show List (${filteredRestaurants.length})`}
                  </span>
                </>
              ) : (
                <>
                  <MapIcon className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{lang === 'id' ? 'Lihat Peta' : 'Show Map'}</span>
                </>
              )}
            </button>
          </div>
        )}
      </main>

      {/* MODAL DETAIL RESTORAN, BUKTI HALAL, PROMO & ULASAN */}
      {detailModalResto && (
        <div
          onClick={() => setDetailModalResto(null)}
          className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[1100] flex items-end sm:items-center justify-center sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-t-3xl sm:rounded-2xl max-w-lg w-full shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[90dvh]"
          >
            {/* 1. HEADER TETAP (Tidak ikut ter-scroll) */}
            <div className="px-5 py-3.5 border-b border-slate-100 bg-white flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${
                    (
                      HALAL_STATUS_CONFIG[detailModalResto.halalStatus] ||
                      HALAL_STATUS_CONFIG.certified
                    ).badgeBg
                  }`}
                >
                  {renderStatusIcon(detailModalResto.halalStatus)}
                  {
                    (
                      HALAL_STATUS_CONFIG[detailModalResto.halalStatus] ||
                      HALAL_STATUS_CONFIG.certified
                    ).label[lang]
                  }
                </span>
                {typeof detailModalResto.distanceKm === 'number' &&
                  Number.isFinite(detailModalResto.distanceKm) && (
                    <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full">
                      {formatDistance(detailModalResto.distanceKm)} {t.awaySuffix}
                    </span>
                  )}
                {(() => {
                  const detailOpen = getOpenStatus(
                    detailModalResto.openingHours,
                    detailModalResto,
                    nowDate
                  );
                  if (detailOpen.status === 'unknown') return null;
                  return (
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                        detailOpen.status === 'open'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {lang === 'id' ? detailOpen.labelId : detailOpen.labelEn}
                    </span>
                  );
                })()}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleShareResto(detailModalResto)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
                    sharedLinkCopied
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                  title={lang === 'id' ? 'Bagikan lokasi restoran' : 'Share restaurant link'}
                >
                  {sharedLinkCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t.linkCopied}</span>
                    </>
                  ) : (
                    <>
                      <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{t.shareBtn}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setDetailModalResto(null)}
                  aria-label="Close"
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 2. AREA KONTEN YANG BISA DI-SCROLL */}
            <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {detailModalResto.name}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {detailModalResto.cuisine?.[lang] ||
                    detailModalResto.cuisine?.en ||
                    'Halal Food'}{' '}
                  • {detailModalResto.city}
                </p>
              </div>

              {/* Kotak Verifikasi Kehalalan */}
              {(() => {
                const extra = detailExtras[detailModalResto.id];
                const verificationNote =
                  extra?.verificationNote || detailModalResto.verificationNote;
                const safeCertificateUrl = getSafeExternalUrl(
                  extra?.certificateUrl ?? detailModalResto.certificateUrl
                );

                return (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                    <p className="text-xs font-bold text-emerald-900">
                      {t.verificationTitle}:{' '}
                      {detailModalResto.certifier?.[lang] ||
                        detailModalResto.certifier?.en ||
                        'Halal'}
                    </p>
                    {verificationNote?.[lang] && (
                      <p className="text-xs text-emerald-800 leading-relaxed">
                        {verificationNote[lang]}
                      </p>
                    )}

                    {safeCertificateUrl && (
                      <div className="pt-2 border-t border-emerald-200/70 space-y-1.5">
                        <p className="text-[11px] font-bold text-emerald-800 flex items-center gap-1">
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>{t.proofPhotoLabel}</span>
                        </p>

                        {certErrorId !== detailModalResto.id ? (
                          <a
                            href={safeCertificateUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block w-full overflow-hidden rounded-xl border border-emerald-200 bg-white"
                          >
                            <img
                              src={safeCertificateUrl}
                              alt="Halal Certificate Proof"
                              onError={() =>
                                setCertErrorId(detailModalResto.id)
                              }
                              className="w-full max-h-48 object-cover hover:scale-[1.02] transition-transform"
                            />
                          </a>
                        ) : (
                          <a
                            href={safeCertificateUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-700 transition"
                          >
                            <span>
                              {lang === 'id'
                                ? 'Lihat Dokumen Verifikasi'
                                : 'View Verification Source'}
                            </span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}

            {/* Tombol Kartu Bahasa Lokal untuk Pelayan */}
            <button
              type="button"
              onClick={() => setIsDietaryOpen(true)}
              className="w-full py-2.5 px-3.5 rounded-xl bg-amber-50 hover:bg-amber-100/80 border border-amber-200 text-amber-900 text-xs font-bold flex items-center justify-between gap-2 transition cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Languages className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  {lang === 'id'
                    ? 'Kartu Bahasa Lokal — Tunjukkan ke Pelayan'
                    : 'Show Staff Dietary Card (Local Language)'}
                </span>
              </span>
              <span className="text-[11px] font-extrabold text-amber-700 shrink-0">
                {lang === 'id' ? 'Buka →' : 'Open →'}
              </span>
            </button>

            {/* Kartu Apresiasi Kontributor (Ucapkan Terima Kasih) */}
            <ContributorTipCard
              key={detailModalResto.id}
              userId={
                detailModalResto.userId ||
                detailModalResto.user_id ||
                FOUNDER_USER_ID ||
                null
              }
              lang={lang}
            />

            {/* Informasi Lokasi & Jam Buka */}
            <div className="space-y-2.5 text-xs text-slate-600">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{detailModalResto.address}</p>
                  {Boolean(detailModalResto.localAddress?.trim()) &&
                    /[^\u0020-\u024F\u2000-\u206F\s]/.test(
                      detailModalResto.localAddress.trim()
                    ) &&
                    detailModalResto.localAddress.trim().toLowerCase() !==
                      (detailModalResto.address || '').trim().toLowerCase() && (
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
                  {t.openingHoursLabel}:{' '}
                  {detailModalResto.openingHours || '11:00 - 21:00'}
                </span>
              </div>

              {/* Tombol Navigasi Google Maps, Apple Maps & Salin Alamat (1 Baris Rapi) */}
              <div className="pt-2 grid grid-cols-3 gap-2">
                {(() => {
                  const placeQuery = encodeURIComponent(
                    [
                      detailModalResto.name,
                      detailModalResto.address,
                      detailModalResto.city,
                      detailModalResto.country,
                    ]
                      .filter(Boolean)
                      .join(', ')
                  );
                  const hasValidCoords =
                    detailModalResto.lat != null &&
                    detailModalResto.lng != null &&
                    Number.isFinite(Number(detailModalResto.lat)) &&
                    Number.isFinite(Number(detailModalResto.lng));

                  const googleMapsPlaceUrl = placeQuery
                    ? `https://www.google.com/maps/search/?api=1&query=${placeQuery}`
                    : hasValidCoords
                      ? `https://www.google.com/maps/search/?api=1&query=${detailModalResto.lat},${detailModalResto.lng}`
                      : 'https://www.google.com/maps';

                  const appleMapsPlaceUrl = placeQuery
                    ? `https://maps.apple.com/?q=${placeQuery}${
                        hasValidCoords
                          ? `&ll=${detailModalResto.lat},${detailModalResto.lng}`
                          : ''
                      }`
                    : hasValidCoords
                      ? `https://maps.apple.com/?ll=${detailModalResto.lat},${detailModalResto.lng}`
                      : 'https://maps.apple.com/';

                  return (
                    <>
                      <a
                        href={googleMapsPlaceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 shadow-xs transition whitespace-nowrap"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>Google Maps</span>
                      </a>

                      <a
                        href={appleMapsPlaceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2 px-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 shadow-xs transition whitespace-nowrap"
                      >
                        <Navigation className="w-3.5 h-3.5 shrink-0" />
                        <span>Apple Maps</span>
                      </a>
                    </>
                  );
                })()}

                <button
                  type="button"
                  onClick={() => handleCopyAddress(detailModalResto)}
                  className="py-2 px-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap"
                  title={
                    lang === 'id'
                      ? 'Salin alamat lokal untuk taksi/peta'
                      : 'Copy local address'
                  }
                >
                  {copiedAddr ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span>{t.copied}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                      <span>{lang === 'id' ? 'Salin' : 'Copy'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Verifikasi Komunitas 1-Klik & Pelaporan */}
            <SpotVerificationBar
              key={`verify-${detailModalResto.id}`}
              spot={detailModalResto}
              currentUser={currentUser}
              lang={lang}
              onRequireAuth={(msg) => requireAuth(() => {}, msg)}
              onOpenReport={(spot) =>
                requireAuth(
                  () => setClaimTargetResto(spot),
                  lang === 'id'
                    ? 'Masuk sebentar untuk mengirim laporan atau memperbarui info tempat ini.'
                    : 'Sign in briefly to report an issue or update this spot.'
                )
              }
            />

            {/* Jadwal Sholat & Masjid Terdekat */}
            <PrayerAndMosqueSection
              key={`prayer-${detailModalResto.id}`}
              lat={detailModalResto.lat}
              lng={detailModalResto.lng}
              city={detailModalResto.city}
              country={detailModalResto.country}
              lang={lang}
            />

            {/* Bagian Ulasan Komunitas */}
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
            </div>

            {/* 3. FOOTER TETAP (2 tombol utama tanpa duplikasi Maps & Share) */}
            <div className="px-5 py-3 border-t border-slate-100 bg-white grid grid-cols-2 gap-2.5 shrink-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <button
                onClick={() => toggleSaveOffline(detailModalResto.id)}
                className={`py-2.5 px-3 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  savedIdSet.has(detailModalResto.id)
                    ? 'bg-amber-50 border-amber-300 text-amber-700'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Bookmark
                  className={`w-4 h-4 ${
                    savedIdSet.has(detailModalResto.id)
                      ? 'fill-amber-500 text-amber-500'
                      : ''
                  }`}
                />
                {savedIdSet.has(detailModalResto.id)
                  ? t.savedOfflineBtn
                  : t.saveOfflineBtn}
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
          restaurants={restaurants}
          onNotify={showToast}
          onSuccess={(newSpot) => {
            if (newSpot) {
              setRestaurants((prev) => {
                const updated = [newSpot, ...prev];
                setLastSpotCount(updated.length);
                writeSpotsToIDB(updated);
                return updated;
              });
              handleRestoSelect(newSpot);
            } else {
              loadFromSupabase();
            }
          }}
        />
      )}

      {/* MODAL MODERASI ADMIN */}
      <AdminModerationModal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        lang={lang}
        currentUser={currentUser}
        onDataChanged={loadFromSupabase}
        onFocusSpot={handleFocusSpotFromActivity}
        onSpotUpdated={(spotId, patch) => {
          setRestaurants((prev) => {
            const next = prev.map((r) =>
              String(r.id) === String(spotId) ? { ...r, ...patch } : r
            );
            writeSpotsToIDB(next);
            return next;
          });
        }}
        onSpotDeleted={(spotId) => {
          setRestaurants((prev) => {
            const next = prev.filter((r) => String(r.id) !== String(spotId));
            setLastSpotCount(next.length);
            writeSpotsToIDB(next);
            return next;
          });
          if (String(activeResto?.id) === String(spotId)) setActiveResto(null);
          if (String(detailModalResto?.id) === String(spotId)) {
            setDetailModalResto(null);
          }
        }}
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
        onNavigate={navigateToPath}
      />

      {/* MODAL KONTRIBUSIKU (MY ACTIVITY) */}
      <MyActivityModal
        isOpen={isMyActivityOpen}
        onClose={() => setIsMyActivityOpen(false)}
        currentUser={currentUser}
        lang={lang}
        restaurants={restaurants}
        savedIds={savedIds}
        onToggleSave={toggleSaveOffline}
        onSelectSpot={handleFocusSpotFromActivity}
        onFocusSpot={handleFocusSpotFromActivity}
        onAvatarUpdated={setProfileAvatarUrl}
        onProfileUpdated={({ fullName }) => setProfileFullName(fullName)}
        onNavigate={navigateToPath}
        onAccountDeleted={() => {
          setCurrentUser(null);
          setIsAdmin(false);
          setProfileAvatarUrl('');
          setProfileFullName('');
          setSavedIds([]);
          setOnlySaved(false);
          setIsMyActivityOpen(false);
          showToast(
            lang === 'id'
              ? 'Akun Anda telah dihapus secara permanen.'
              : 'Your account has been permanently deleted.',
            'success'
          );
        }}
      />

      {/* MODAL KARTU BAHASA LOKAL UNTUK PELAYAN */}
      <DietaryCardModal
        isOpen={isDietaryOpen}
        onClose={() => setIsDietaryOpen(false)}
        country={detailModalResto?.country}
        restaurantName={detailModalResto?.name}
        lang={lang}
      />

      {/* MODAL LEADERBOARD KONTRIBUTOR */}
      <LeaderboardModal
        isOpen={isLeaderboardOpen}
        onClose={() => setIsLeaderboardOpen(false)}
        lang={lang}
        onOpenSubmitSpot={() =>
          requireAuth(
            () => setIsSubmitModalOpen(true),
            lang === 'id'
              ? 'Masuk sebentar untuk menambahkan restoran halal baru.'
              : 'Sign in briefly to submit a new halal restaurant.'
          )
        }
      />
    </div>
  );
}
