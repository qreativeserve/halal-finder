import { useState, useMemo } from 'react';
import {
  Coordinates,
  CalculationMethod,
  PrayerTimes,
  Prayer,
  Qibla,
} from 'adhan';
import {
  Compass,
  Clock,
  MapPin,
  Search,
  ExternalLink,
  Loader2,
  Footprints,
} from 'lucide-react';

// Cache hasil pencarian masjid di memori per area (~100m)
const mosqueCache = new Map();

const COUNTRY_TIMEZONES = {
  japan: 'Asia/Tokyo',
  'south korea': 'Asia/Seoul',
  korea: 'Asia/Seoul',
  taiwan: 'Asia/Taipei',
  china: 'Asia/Shanghai',
  'hong kong': 'Asia/Hong_Kong',
  singapore: 'Asia/Singapore',
  malaysia: 'Asia/Kuala_Lumpur',
  thailand: 'Asia/Bangkok',
  vietnam: 'Asia/Ho_Chi_Minh',
  philippines: 'Asia/Manila',
  india: 'Asia/Kolkata',
  pakistan: 'Asia/Karachi',
  bangladesh: 'Asia/Dhaka',
  turkey: 'Europe/Istanbul',
  türkiye: 'Europe/Istanbul',
  'saudi arabia': 'Asia/Riyadh',
  uae: 'Asia/Dubai',
  'united arab emirates': 'Asia/Dubai',
  qatar: 'Asia/Qatar',
  'united kingdom': 'Europe/London',
  uk: 'Europe/London',
  france: 'Europe/Paris',
  germany: 'Europe/Berlin',
  netherlands: 'Europe/Amsterdam',
  spain: 'Europe/Madrid',
  italy: 'Europe/Rome',
  switzerland: 'Europe/Zurich',
  'new zealand': 'Pacific/Auckland',
  canada: 'America/Toronto',
};

function resolveTimeZone(country, city, lng) {
  const c = (country || '').trim().toLowerCase();
  const ct = (city || '').trim().toLowerCase();

  if (c === 'indonesia') {
    if (
      ct.includes('makassar') ||
      ct.includes('bali') ||
      ct.includes('denpasar') ||
      ct.includes('lombok') ||
      ct.includes('balikpapan') ||
      ct.includes('manado')
    ) {
      return { iana: 'Asia/Makassar', offsetHours: 8 };
    }
    if (ct.includes('jayapura') || ct.includes('papua')) {
      return { iana: 'Asia/Jayapura', offsetHours: 9 };
    }
    return { iana: 'Asia/Jakarta', offsetHours: 7 };
  }

  if (c === 'australia') {
    if (ct.includes('perth')) return { iana: 'Australia/Perth', offsetHours: 8 };
    if (ct.includes('melbourne'))
      return { iana: 'Australia/Melbourne', offsetHours: 10 };
    return { iana: 'Australia/Sydney', offsetHours: 10 };
  }

  if (c === 'usa' || c === 'united states') {
    if (
      ct.includes('los angeles') ||
      ct.includes('san francisco') ||
      ct.includes('seattle')
    ) {
      return { iana: 'America/Los_Angeles', offsetHours: -8 };
    }
    if (ct.includes('chicago') || ct.includes('houston')) {
      return { iana: 'America/Chicago', offsetHours: -6 };
    }
    return { iana: 'America/New_York', offsetHours: -5 };
  }

  if (COUNTRY_TIMEZONES[c]) {
    return { iana: COUNTRY_TIMEZONES[c], offsetHours: null };
  }

  const estOffset = Math.max(-12, Math.min(14, Math.round(lng / 15)));
  return { iana: null, offsetHours: estOffset };
}

function formatPrayerTime(date, tzInfo) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '--:--';

  if (tzInfo.iana) {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        timeZone: tzInfo.iana,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).format(date);
    } catch {
      // fallback ke offset
    }
  }

  const offset = tzInfo.offsetHours ?? 0;
  const shifted = new Date(date.getTime() + offset * 3600 * 1000);
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function getTimeZoneLabel(date, tzInfo) {
  if (tzInfo.iana) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tzInfo.iana,
        timeZoneName: 'short',
      }).formatToParts(date);
      const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value;
      if (tzPart) return `${tzPart} (${tzInfo.iana.split('/').pop().replace('_', ' ')})`;
    } catch {
      // fallback
    }
    return tzInfo.iana;
  }
  const off = tzInfo.offsetHours ?? 0;
  return `UTC${off >= 0 ? '+' : ''}${off}`;
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function fetchOverpassWithFallback(query) {
  const endpoints = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
  ];

  let lastError = null;
  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }
  }
  throw lastError || new Error('Overpass request failed');
}

export default function PrayerAndMosqueSection({
  lat,
  lng,
  city,
  country,
  lang,
}) {
  const isId = lang === 'id';
  const numLat = Number(lat);
  const numLng = Number(lng);
  const hasValidCoords =
    Number.isFinite(numLat) &&
    Number.isFinite(numLng) &&
    (numLat !== 0 || numLng !== 0);

  const cacheKey = hasValidCoords
    ? `${numLat.toFixed(3)},${numLng.toFixed(3)}`
    : '';

  const [now] = useState(() => new Date());
  const [mosques, setMosques] = useState(() =>
    cacheKey && mosqueCache.has(cacheKey) ? mosqueCache.get(cacheKey) : null
  );
  const [loadingMosques, setLoadingMosques] = useState(false);
  const [mosqueError, setMosqueError] = useState(false);

  const prayerInfo = useMemo(() => {
    if (!hasValidCoords) return null;
    try {
      const coords = new Coordinates(numLat, numLng);
      const params = CalculationMethod.MuslimWorldLeague();
      const prayerTimes = new PrayerTimes(coords, now, params);
      const qiblaDeg = Math.round(Qibla(coords));
      const next = prayerTimes.nextPrayer();
      const tzInfo = resolveTimeZone(country, city, numLng);
      const tzLabel = getTimeZoneLabel(now, tzInfo);

      const slots = [
        {
          key: Prayer.Fajr,
          label: isId ? 'Subuh' : 'Fajr',
          time: formatPrayerTime(prayerTimes.fajr, tzInfo),
        },
        {
          key: Prayer.Dhuhr,
          label: isId ? 'Dzuhur' : 'Dhuhr',
          time: formatPrayerTime(prayerTimes.dhuhr, tzInfo),
        },
        {
          key: Prayer.Asr,
          label: isId ? 'Ashar' : 'Asr',
          time: formatPrayerTime(prayerTimes.asr, tzInfo),
        },
        {
          key: Prayer.Maghrib,
          label: 'Maghrib',
          time: formatPrayerTime(prayerTimes.maghrib, tzInfo),
        },
        {
          key: Prayer.Isha,
          label: isId ? 'Isya' : 'Isha',
          time: formatPrayerTime(prayerTimes.isha, tzInfo),
        },
      ];

      return { slots, next, qiblaDeg, tzLabel };
    } catch {
      return null;
    }
  }, [hasValidCoords, numLat, numLng, country, city, isId, now]);

  if (!hasValidCoords || !prayerInfo) return null;

  const googleMosqueSearchUrl = `https://www.google.com/maps/search/mosque/@${numLat},${numLng},15z`;

  const handleFindMosques = async () => {
    if (cacheKey && mosqueCache.has(cacheKey)) {
      setMosques(mosqueCache.get(cacheKey));
      setMosqueError(false);
      return;
    }

    setLoadingMosques(true);
    setMosqueError(false);
    try {
      const query = `[out:json][timeout:10];(node["amenity"="place_of_worship"]["religion"="muslim"](around:2000,${numLat},${numLng});way["amenity"="place_of_worship"]["religion"="muslim"](around:2000,${numLat},${numLng}););out center 15;`;
      const data = await fetchOverpassWithFallback(query);
      const elements = Array.isArray(data?.elements) ? data.elements : [];

      const parsed = elements
        .map((el) => {
          const mLat = Number(el.lat ?? el.center?.lat);
          const mLng = Number(el.lon ?? el.center?.lon);
          if (!Number.isFinite(mLat) || !Number.isFinite(mLng)) return null;
          const tags = el.tags || {};
          const name =
            tags['name:en'] ||
            tags.name ||
            tags['name:ja'] ||
            tags['name:id'] ||
            (isId ? 'Masjid / Mushola' : 'Mosque / Prayer Room');
          const distMeters = Math.round(
            haversineMeters(numLat, numLng, mLat, mLng)
          );
          return {
            id: `${el.type}-${el.id}`,
            name,
            lat: mLat,
            lng: mLng,
            distMeters,
            walkMins: Math.max(1, Math.round(distMeters / 75)),
          };
        })
        .filter(Boolean)
        .sort((a, b) => a.distMeters - b.distMeters)
        .slice(0, 5);

      mosqueCache.set(cacheKey, parsed);
      setMosques(parsed);
    } catch {
      setMosqueError(true);
    } finally {
      setLoadingMosques(false);
    }
  };

  return (
    <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-3">
      {/* Header Jadwal Sholat & Kiblat */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold text-slate-900 truncate">
              {isId ? 'Jadwal Sholat Hari Ini' : "Today's Prayer Times"}
            </h3>
            <p className="text-[10px] text-slate-500 truncate">
              {prayerInfo.tzLabel}
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
          <Compass className="w-3 h-3" />
          <span>
            {isId ? 'Kiblat' : 'Qibla'} {prayerInfo.qiblaDeg}°
          </span>
        </span>
      </div>

      {/* Grid 5 Waktu Sholat */}
      <div className="grid grid-cols-5 gap-1.5">
        {prayerInfo.slots.map((slot) => {
          const isNext = prayerInfo.next === slot.key;
          return (
            <div
              key={slot.key}
              className={`rounded-xl py-2 px-1 text-center border transition ${
                isNext
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                  : 'bg-white text-slate-700 border-slate-200/80'
              }`}
            >
              <div
                className={`text-[10px] font-semibold ${
                  isNext ? 'text-emerald-100' : 'text-slate-500'
                }`}
              >
                {slot.label}
              </div>
              <div className="text-xs font-extrabold mt-0.5 tabular-nums">
                {slot.time}
              </div>
            </div>
          );
        })}
      </div>

      {/* Pencarian Masjid Terdekat (On-Demand) */}
      <div className="pt-2 border-t border-slate-200/80 space-y-2.5">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={loadingMosques}
            onClick={handleFindMosques}
            className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            {loadingMosques ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Search className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="truncate">
              {loadingMosques
                ? isId
                  ? 'Mencari...'
                  : 'Searching...'
                : isId
                ? 'Cari Masjid Terdekat'
                : 'Find Nearby Mosques'}
            </span>
          </button>

          <a
            href={googleMosqueSearchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="py-2 px-2.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0 text-slate-500" />
            <span className="truncate">
              {isId ? 'Buka di Google Maps' : 'Search on Google Maps'}
            </span>
          </a>
        </div>

        {mosqueError && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
            {isId
              ? 'Server peta masjid sedang sibuk/timeout. Gunakan tombol "Buka di Google Maps" di atas.'
              : 'Nearby mosque server is busy or timed out. Please use "Search on Google Maps" above.'}
          </div>
        )}

        {Array.isArray(mosques) && mosques.length === 0 && !mosqueError && (
          <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-[11px] text-slate-600">
            {isId
              ? 'Tidak ada masjid/mushola terdata di OpenStreetMap dalam radius 2 km. Coba cek lewat Google Maps.'
              : 'No mosques mapped in OpenStreetMap within 2 km. Try checking Google Maps above.'}
          </div>
        )}

        {Array.isArray(mosques) && mosques.length > 0 && (
          <div className="space-y-1.5">
            {mosques.map((m) => (
              <div
                key={m.id}
                className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                    <span className="truncate">{m.name}</span>
                  </p>
                  <p className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-2">
                    <span>
                      {m.distMeters < 1000
                        ? `${m.distMeters} m`
                        : `${(m.distMeters / 1000).toFixed(1)} km`}
                    </span>
                    <span className="inline-flex items-center gap-0.5">
                      <Footprints className="w-3 h-3" />~{m.walkMins}{' '}
                      {isId ? 'mnt' : 'min'}
                    </span>
                  </p>
                </div>

                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${m.lat},${m.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition"
                >
                  <span>{isId ? 'Rute' : 'Maps'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
