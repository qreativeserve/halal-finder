import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  useMap,
  useMapEvents,
} from 'react-leaflet';
import L from 'leaflet';
import {
  X,
  Upload,
  Tag,
  LocateFixed,
  Loader2,
  Store,
  Users,
  CheckCircle2,
  MapPin,
  Sparkles,
  Search,
  AlertTriangle,
} from 'lucide-react';
import { HALAL_STATUS_CONFIG, UI_TEXT } from '../data/restaurants';
import {
  supabase,
  isSupabaseConfigured,
  uploadProofImage,
} from '../lib/supabase';
import { findPossibleDuplicates } from '../utils/duplicateCheck';

// Pin hijau khusus untuk penanda lokasi di form
const pickerPinIcon = L.divIcon({
  className: 'picker-pin-icon',
  html: `
    <div style="filter: drop-shadow(0 4px 6px rgba(0,0,0,0.25));">
      <svg width="38" height="46" viewBox="0 0 36 44" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M18 0C8.05888 0 0 8.05888 0 18C0 30.5 18 44 18 44C18 44 36 30.5 36 18C36 8.05888 27.9411 0 18 0Z" fill="#059669"/>
        <circle cx="18" cy="17" r="7" fill="white"/>
      </svg>
    </div>
  `,
  iconSize: [38, 46],
  iconAnchor: [19, 46],
});

// Helper untuk mengekstrak struktur alamat Nominatim lintas negara
function extractLocationFromNominatim(data) {
  const addr = data?.address || {};

  const detectedCountry = addr.country || '';

  const detectedCity =
    addr.city ||
    addr.town ||
    addr.village ||
    addr.municipality ||
    addr.state ||
    addr.province ||
    '';

  const detectedArea =
    addr.suburb ||
    addr.neighbourhood ||
    addr.quarter ||
    addr.city_district ||
    addr.borough ||
    '';

  const streetParts = [
    addr.house_number,
    addr.road,
    detectedArea,
    detectedCity,
    addr.postcode,
  ].filter(Boolean);

  const formattedAddress =
    streetParts.length > 0 ? streetParts.join(', ') : data?.display_name || '';

  return {
    country: detectedCountry,
    city: detectedCity,
    area: detectedArea,
    address: formattedAddress,
  };
}

// Komponen internal untuk menangkap klik peta, menggeser kamera, & memperbaiki ukuran modal
function InteractiveLocationPicker({ position, onSelectPosition }) {
  const map = useMap();
  const markerRef = useRef(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => clearTimeout(timer);
  }, [map]);

  useEffect(() => {
    if (position && !Number.isNaN(position[0]) && !Number.isNaN(position[1])) {
      map.flyTo(position, Math.max(map.getZoom(), 15), { duration: 0.8 });
    }
  }, [position, map]);

  useMapEvents({
    click(e) {
      onSelectPosition(e.latlng.lat, e.latlng.lng);
    },
  });

  const eventHandlers = useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker != null) {
          const { lat, lng } = marker.getLatLng();
          onSelectPosition(lat, lng);
        }
      },
    }),
    [onSelectPosition]
  );

  return (
    <Marker
      draggable={true}
      eventHandlers={eventHandlers}
      position={position}
      ref={markerRef}
      icon={pickerPinIcon}
    />
  );
}

export default function SubmitSpotModal({
  isOpen,
  onClose,
  lang,
  onSuccess,
  onNotify,
  initialCoords,
  currentUser,
  restaurants = [],
}) {
  const t = UI_TEXT[lang];

  const [role, setRole] = useState('merchant');
  const [loading, setLoading] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [geocodingLoading, setGeocodingLoading] = useState(false);
  const [geocodingSuccess, setGeocodingSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [proofFile, setProofFile] = useState(null);

  // State khusus Forward Geocoding (pencarian tempat di atas peta mini)
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState([]);
  const [placeSearching, setPlaceSearching] = useState(false);
  const [placeNotFound, setPlaceNotFound] = useState(false);

  const abortControllerRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    country: 'Japan',
    city: 'Tokyo',
    area: '',
    cuisineEn: '',
    cuisineId: '',
    halalStatus: 'certified',
    certifier: '',
    noteEn: '',
    noteId: '',
    address: '',
    localAddress: '',
    lat: initialCoords ? initialCoords.lat.toFixed(6) : '35.689500',
    lng: initialCoords ? initialCoords.lng.toFixed(6) : '139.691700',
    openingHours: '11:00 - 21:30',
    hasPrayerRoom: false,
    promoTitleEn: '',
    promoTitleId: '',
    promoCode: '',
    promoValidUntil: 'Dec 31, 2026',
  });

  // Reverse Geocoding saat pin peta diklik atau digeser
  const fetchAddressFromCoords = useCallback(async (lat, lng) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setGeocodingLoading(true);
    setGeocodingSuccess(false);

    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&addressdetails=1&accept-language=en`;
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) throw new Error('Geocoding request failed');
      const data = await response.json();
      const parsed = extractLocationFromNominatim(data);

      setForm((prev) => ({
        ...prev,
        country: parsed.country || prev.country,
        city: parsed.city || prev.city,
        area: parsed.area || prev.area,
        address: parsed.address || prev.address,
      }));

      setGeocodingSuccess(true);
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.warn('Nominatim reverse geocoding skipped:', err.message);
      }
    } finally {
      if (!controller.signal.aborted) {
        setGeocodingLoading(false);
      }
    }
  }, []);

  const handleMapCoordinatePick = useCallback(
    (lat, lng) => {
      setForm((prev) => ({
        ...prev,
        lat: lat.toFixed(6),
        lng: lng.toFixed(6),
      }));
      fetchAddressFromCoords(lat, lng);
    },
    [fetchAddressFromCoords]
  );

  // Forward Geocoding: mencari koordinat dari nama tempat / jalan / stasiun
  const handleForwardSearch = async () => {
    const trimmed = placeQuery.trim();
    if (!trimmed) return;

    setPlaceSearching(true);
    setPlaceNotFound(false);
    setPlaceResults([]);

    try {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
        trimmed
      )}&addressdetails=1&limit=5&accept-language=en`;

      const response = await fetch(url, {
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) throw new Error('Search request failed');
      const results = await response.json();

      if (Array.isArray(results) && results.length > 0) {
        setPlaceResults(results);
      } else {
        setPlaceNotFound(true);
      }
    } catch (err) {
      console.warn('Nominatim forward search error:', err.message);
      setPlaceNotFound(true);
    } finally {
      setPlaceSearching(false);
    }
  };

  // Saat salah satu hasil pencarian lokasi diklik
  const handleSelectSearchResult = (item) => {
    const lat = parseFloat(item.lat);
    const lng = parseFloat(item.lon);
    const parsed = extractLocationFromNominatim(item);

    setForm((prev) => ({
      ...prev,
      lat: lat.toFixed(6),
      lng: lng.toFixed(6),
      country: parsed.country || prev.country,
      city: parsed.city || prev.city,
      area: parsed.area || prev.area,
      address: parsed.address || prev.address,
    }));

    setPlaceResults([]);
    setPlaceNotFound(false);
    setGeocodingSuccess(true);
  };

  useEffect(() => {
    if (!isOpen || !initialCoords) return;
    const id = setTimeout(() => {
      fetchAddressFromCoords(initialCoords.lat, initialCoords.lng);
    }, 0);
    return () => {
      clearTimeout(id);
      abortControllerRef.current?.abort();
    };
  }, [isOpen, initialCoords, fetchAddressFromCoords]);

  const possibleDuplicates = useMemo(() => {
    if (!form.name || form.name.trim().length < 3) return [];
    return findPossibleDuplicates(
      { name: form.name, city: form.city, lat: form.lat, lng: form.lng },
      restaurants
    );
  }, [form.name, form.city, form.lat, form.lng, restaurants]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setForm((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Geolocation is not supported by your browser.');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        handleMapCoordinatePick(pos.coords.latitude, pos.coords.longitude);
        setGpsLoading(false);
      },
      () => {
        setErrorMsg(
          'Unable to access GPS location. Please search or click directly on the map.'
        );
        setGpsLoading(false);
      }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setLoading(true);

    try {
      let certificateUrl = null;
      if (proofFile && isSupabaseConfigured) {
        certificateUrl = await uploadProofImage(proofFile);
      }

      const finalCuisineEn = form.cuisineEn.trim() || form.cuisineId.trim();
      const finalCuisineId = form.cuisineId.trim() || form.cuisineEn.trim();
      const finalNoteEn = form.noteEn.trim() || form.noteId.trim();
      const finalNoteId = form.noteId.trim() || form.noteEn.trim();

      const hasPromo =
        (form.promoTitleEn.trim() || form.promoTitleId.trim()) &&
        form.promoCode.trim();

      const finalPromoEn = form.promoTitleEn.trim() || form.promoTitleId.trim();
      const finalPromoId = form.promoTitleId.trim() || form.promoTitleEn.trim();

      const dbPayload = {
        user_id: currentUser?.id || null,
        name: form.name.trim(),
        country: form.country.trim(),
        city: form.city.trim(),
        area: form.area.trim(),
        cuisine_en: finalCuisineEn,
        cuisine_id: finalCuisineId,
        address: form.address.trim(),
        local_address: form.localAddress.trim() || null,
        lat: parseFloat(form.lat),
        lng: parseFloat(form.lng),
        halal_status: form.halalStatus,
        certifier: form.certifier.trim(),
        verification_note_en: finalNoteEn,
        verification_note_id: finalNoteId,
        certificate_url: certificateUrl,
        opening_hours: form.openingHours.trim(),
        has_prayer_room: form.hasPrayerRoom,
        promo_title_en: hasPromo ? finalPromoEn : null,
        promo_title_id: hasPromo ? finalPromoId : null,
        promo_code: hasPromo ? form.promoCode.trim().toUpperCase() : null,
        promo_valid_until: hasPromo ? form.promoValidUntil.trim() : null,
        submitted_by_role: role,
        is_approved: !isSupabaseConfigured,
      };

      let insertedId = `local-${Date.now()}`;

      if (isSupabaseConfigured) {
        const { data, error } = await supabase
          .from('restaurants')
          .insert([dbPayload])
          .select()
          .single();

        if (error) throw error;
        if (data?.id) insertedId = data.id;
      }

      const newRestoForMap = {
        id: insertedId,
        name: dbPayload.name,
        country: dbPayload.country,
        city: dbPayload.city,
        area: dbPayload.area,
        cuisine: {
          en: dbPayload.cuisine_en,
          id: dbPayload.cuisine_id,
        },
        address: dbPayload.address,
        localAddress: dbPayload.local_address,
        lat: dbPayload.lat,
        lng: dbPayload.lng,
        halalStatus: dbPayload.halal_status,
        certifier: {
          en: dbPayload.certifier,
          id: dbPayload.certifier,
        },
        verificationNote: {
          en: dbPayload.verification_note_en,
          id: dbPayload.verification_note_id,
        },
        certificateUrl: dbPayload.certificate_url,
        openingHours: dbPayload.opening_hours,
        hasPrayerRoom: dbPayload.has_prayer_room,
        rating: 5.0,
        reviewCount: 1,
        promo: hasPromo
          ? {
              title: {
                en: dbPayload.promo_title_en,
                id: dbPayload.promo_title_id,
              },
              code: dbPayload.promo_code,
              validUntil: {
                en: dbPayload.promo_valid_until,
                id: dbPayload.promo_valid_until,
              },
            }
          : null,
      };

      if (isSupabaseConfigured) {
        onNotify?.(t.pendingNotice, 'success');
        onSuccess?.(null);
      } else {
        onNotify?.(t.submitSuccess, 'success');
        onSuccess?.(newRestoForMap);
      }
      onClose();
    } catch (err) {
      const msg = err.message || 'Failed to save data. Please try again.';
      setErrorMsg(msg);
      onNotify?.(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  const markerPosition = [
    parseFloat(form.lat) || 35.6895,
    parseFloat(form.lng) || 139.6917,
  ];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[1150] flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-t-3xl sm:rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-200 flex flex-col max-h-[90dvh]"
      >
        {/* Header Modal */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {t.modalFormTitle}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t.modalFormSubtitle}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-6 overflow-y-auto space-y-5 text-xs"
        >
          {/* Pilih Peran Pengirim */}
          <div className="grid grid-cols-2 gap-2.5 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setRole('merchant')}
              className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                role === 'merchant'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Store className="w-4 h-4" />
              {t.roleMerchant}
            </button>
            <button
              type="button"
              onClick={() => setRole('traveler')}
              className={`py-2 px-3 rounded-lg font-semibold flex items-center justify-center gap-2 transition cursor-pointer ${
                role === 'traveler'
                  ? 'bg-white text-emerald-700 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users className="w-4 h-4" />
              {t.roleTraveler}
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 font-medium">
              {errorMsg}
            </div>
          )}

          {/* Nama Restoran & Jenis Masakan */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                {t.restoNameLabel}
              </label>
              <input
                required
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="e.g. Tendon Itsuki Ginza Halal"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t.cuisineEnLabel}
              </label>
              <input
                required
                name="cuisineEn"
                value={form.cuisineEn}
                onChange={handleChange}
                placeholder="e.g. Halal Tempura & Rice Bowl"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {t.cuisineIdLabel}
              </label>
              <input
                name="cuisineId"
                value={form.cuisineId}
                onChange={handleChange}
                placeholder="misal: Tempura & Nasi Halal"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          {/* PEMILIH LOKASI INTERAKTIF + FORWARD & REVERSE GEOCODING */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="flex items-center gap-1.5 font-bold text-slate-800">
                  <MapPin className="w-4 h-4 text-emerald-600" />
                  {t.mapPickerLabel}
                </label>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {t.mapPickerHint}
                </p>
              </div>

              <button
                type="button"
                onClick={handleUseGps}
                disabled={gpsLoading}
                className="py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer"
              >
                {gpsLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="w-3.5 h-3.5" />
                )}
                {t.useGpsBtn}
              </button>
            </div>

            {/* KOLOM PENCARIAN TEMPAT / JALAN (FORWARD GEOCODING) */}
            <div className="relative">
              <div className="flex gap-1.5">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={placeQuery}
                    onChange={(e) => {
                      setPlaceQuery(e.target.value);
                      if (placeNotFound) setPlaceNotFound(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault(); // Mencegah submit form utama
                        handleForwardSearch();
                      }
                    }}
                    placeholder={t.mapSearchPlaceholder}
                    className="w-full pl-8 pr-7 py-2 rounded-xl bg-white border border-slate-300 focus:border-emerald-500 outline-none text-xs"
                  />
                  {placeQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlaceQuery('');
                        setPlaceResults([]);
                        setPlaceNotFound(false);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleForwardSearch}
                  disabled={placeSearching || !placeQuery.trim()}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  {placeSearching ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {t.mapSearching}
                    </>
                  ) : (
                    t.mapSearchBtn
                  )}
                </button>
              </div>

              {/* Dropdown Hasil Pencarian Tempat */}
              {placeResults.length > 0 && (
                <div className="mt-1.5 bg-white rounded-xl border border-slate-200 shadow-lg divide-y divide-slate-100 overflow-hidden z-20 relative">
                  {placeResults.map((item) => (
                    <button
                      key={item.place_id}
                      type="button"
                      onClick={() => handleSelectSearchResult(item)}
                      className="w-full text-left px-3 py-2.5 hover:bg-emerald-50 transition flex items-start gap-2 cursor-pointer"
                    >
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span className="text-[11px] text-slate-700 leading-snug line-clamp-2">
                        {item.display_name}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {placeNotFound && (
                <p className="mt-1.5 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-lg">
                  {t.mapNoResults}
                </p>
              )}
            </div>

            {/* Mini Map Leaflet */}
            <div className="h-56 w-full rounded-xl overflow-hidden border border-slate-300 relative z-0">
              <MapContainer
                center={markerPosition}
                zoom={14}
                className="w-full h-full cursor-crosshair"
              >
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <InteractiveLocationPicker
                  position={markerPosition}
                  onSelectPosition={handleMapCoordinatePick}
                />
              </MapContainer>
            </div>

            {/* Status Indikator Geocoding */}
            {(geocodingLoading || geocodingSuccess) && (
              <div
                className={`px-3 py-1.5 rounded-lg flex items-center gap-2 text-[11px] font-medium ${
                  geocodingLoading
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                {geocodingLoading ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    <span>{t.fetchingAddress}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.addressDetected}</span>
                  </>
                )}
              </div>
            )}

            {/* Negara, Kota, Area (Terisi Otomatis) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.countryLabel}
                </label>
                <input
                  required
                  name="country"
                  value={form.country}
                  onChange={handleChange}
                  placeholder="Japan"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.cityLabel}
                </label>
                <input
                  required
                  name="city"
                  value={form.city}
                  onChange={handleChange}
                  placeholder="Tokyo"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.areaLabel}
                </label>
                <input
                  required
                  name="area"
                  value={form.area}
                  onChange={handleChange}
                  placeholder="Ginza"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
            </div>

            {/* Alamat Jalan & Aksara Lokal */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.addressLabel}
                </label>
                <input
                  required
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                  placeholder="3-2-1 Ginza, Chuo-ku, Tokyo"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.localAddressInputLabel}
                </label>
                <input
                  name="localAddress"
                  value={form.localAddress}
                  onChange={handleChange}
                  placeholder="東京都中央区銀座3-2-1"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-slate-300 focus:border-emerald-500 outline-none"
                />
              </div>
            </div>

            {/* Koordinat Terisi Otomatis */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {t.latLabel}
                </label>
                <input
                  required
                  type="number"
                  step="any"
                  name="lat"
                  value={form.lat}
                  onChange={handleChange}
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-mono text-[11px] outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">
                  {t.lngLabel}
                </label>
                <input
                  required
                  type="number"
                  step="any"
                  name="lng"
                  value={form.lng}
                  onChange={handleChange}
                  className="w-full px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-mono text-[11px] outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 pt-1 cursor-pointer">
              <input
                type="checkbox"
                name="hasPrayerRoom"
                checked={form.hasPrayerRoom}
                onChange={handleChange}
                className="rounded text-emerald-600 focus:ring-emerald-500"
              />
              <span className="font-medium text-slate-700">
                {t.prayerRoomCheck}
              </span>
            </label>
          </div>

          {/* Verifikasi Kehalalan */}
          <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-emerald-950 mb-1">
                  {t.halalStatusLabel}
                </label>
                <select
                  name="halalStatus"
                  value={form.halalStatus}
                  onChange={handleChange}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-300 focus:border-emerald-600 outline-none"
                >
                  {Object.entries(HALAL_STATUS_CONFIG).map(([key, cfg]) => (
                    <option key={key} value={key}>
                      {cfg.label[lang]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-emerald-950 mb-1">
                  {t.certifierLabel}
                </label>
                <input
                  required
                  name="certifier"
                  value={form.certifier}
                  onChange={handleChange}
                  placeholder="e.g. NAHA / JHF / Muslim-Owned"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-300 focus:border-emerald-600 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-emerald-950 mb-1">
                  {t.noteEnLabel}
                </label>
                <textarea
                  required
                  rows={2}
                  name="noteEn"
                  value={form.noteEn}
                  onChange={handleChange}
                  placeholder="No mirin, no alcohol, halal-certified meat..."
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-300 focus:border-emerald-600 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-emerald-950 mb-1">
                  {t.noteIdLabel}
                </label>
                <textarea
                  rows={2}
                  name="noteId"
                  value={form.noteId}
                  onChange={handleChange}
                  placeholder="Tanpa mirin, tanpa alkohol, daging bersertifikat halal..."
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-300 focus:border-emerald-600 outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-emerald-950 mb-1">
                {t.proofUploadLabel}
              </label>
              <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white border border-dashed border-emerald-400 cursor-pointer hover:bg-emerald-50 transition">
                <Upload className="w-4 h-4 text-emerald-600" />
                <span className="text-slate-600 truncate">
                  {proofFile ? proofFile.name : 'JPG, PNG, WEBP (Max 5MB)'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {/* Bagian Promosi Usaha */}
          <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 space-y-3">
            <div className="flex items-center gap-1.5 text-rose-800 font-bold">
              <Tag className="w-4 h-4" />
              <span>{t.promoSectionTitle}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.promoTitleEnLabel}
                </label>
                <input
                  name="promoTitleEn"
                  value={form.promoTitleEn}
                  onChange={handleChange}
                  placeholder="e.g. 15% Off All Ramen Sets"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-rose-200 focus:border-rose-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.promoTitleIdLabel}
                </label>
                <input
                  name="promoTitleId"
                  value={form.promoTitleId}
                  onChange={handleChange}
                  placeholder="misal: Diskon 15% Semua Paket Ramen"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-rose-200 focus:border-rose-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.promoCodeLabel}
                </label>
                <input
                  name="promoCode"
                  value={form.promoCode}
                  onChange={handleChange}
                  placeholder="HALALGINZA15"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-rose-200 focus:border-rose-500 outline-none uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {t.promoValidLabel}
                </label>
                <input
                  name="promoValidUntil"
                  value={form.promoValidUntil}
                  onChange={handleChange}
                  placeholder="Dec 31, 2026"
                  className="w-full px-3 py-2 rounded-xl bg-white border border-rose-200 focus:border-rose-500 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Peringatan Potensi Duplikat */}
          {possibleDuplicates.length > 0 && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 space-y-2">
              <div className="flex items-start gap-2 text-amber-900">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-bold">
                    {lang === 'id'
                      ? 'Lokasi serupa sudah terdaftar di peta:'
                      : 'A similar spot is already listed:'}
                  </p>
                  <ul className="mt-1 space-y-1">
                    {possibleDuplicates.slice(0, 2).map(({ spot, distance }) => (
                      <li key={spot.id} className="text-amber-800">
                        • <strong>{spot.name}</strong> ({spot.area}, {spot.city}
                        {Number.isFinite(distance) ? ` — ±${distance}m` : ''})
                      </li>
                    ))}
                  </ul>
                  <p className="text-[11px] text-amber-700 mt-1.5">
                    {lang === 'id'
                      ? 'Jika ini tempat yang sama, kamu bisa langsung menulis ulasan atau mengunggah foto bukti halal di halaman detailnya. Tetap lanjutkan hanya jika ini cabang/restoran yang berbeda.'
                      : 'If this is the same place, please leave a review or halal proof photo on its detail page instead. Continue only if it is a different venue.'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Tombol Submit */}
          <div className="pt-2 flex justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t.submittingBtn}
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  {t.submitBtn}
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
