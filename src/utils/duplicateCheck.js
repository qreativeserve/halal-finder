// Hitung jarak antara dua koordinat dalam satuan meter (Haversine)
export function getDistanceMeters(lat1, lng1, lat2, lng2) {
  if (
    lat1 == null ||
    lng1 == null ||
    lat2 == null ||
    lng2 == null ||
    Number.isNaN(Number(lat1)) ||
    Number.isNaN(Number(lng1))
  ) {
    return Infinity;
  }

  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(Number(lat2) - Number(lat1));
  const dLng = toRad(Number(lng2) - Number(lng1));

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(Number(lat1))) *
      Math.cos(toRad(Number(lat2))) *
      Math.sin(dLng / 2) ** 2;

  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Normalisasi nama restoran (buang kata umum agar perbandingan akurat)
function tokenizeName(name = '') {
  const stopWords = new Set([
    'halal',
    'restaurant',
    'restoran',
    'cafe',
    'tokyo',
    'osaka',
    'kyoto',
    'japan',
    'the',
    'and',
  ]);
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopWords.has(w));
}

export function findPossibleDuplicates(candidate, existingList = []) {
  const candTokens = tokenizeName(candidate.name);
  const hasCoords =
    candidate.lat !== '' &&
    candidate.lng !== '' &&
    !Number.isNaN(Number(candidate.lat)) &&
    !Number.isNaN(Number(candidate.lng));

  return existingList
    .filter((item) => String(item.id) !== String(candidate.id))
    .map((item) => {
      const distance = hasCoords
        ? Math.round(
            getDistanceMeters(candidate.lat, candidate.lng, item.lat, item.lng)
          )
        : Infinity;

      const itemTokens = tokenizeName(item.name);
      const sharedTokens = candTokens.filter((t) => itemTokens.includes(t));
      const sameCity =
        candidate.city &&
        item.city &&
        candidate.city.trim().toLowerCase() === item.city.trim().toLowerCase();

      const isNameSimilar =
        candTokens.length > 0 &&
        sharedTokens.length >= Math.min(2, candTokens.length);

      // Dianggap potensi duplikat jika:
      // 1. Jarak sangat dekat (< 80m) dengan nama mirip, ATAU
      // 2. Nama sangat mirip di kota yang sama, ATAU
      // 3. Titik koordinat hampir persis sama (< 25m)
      const isMatch =
        (distance <= 80 && sharedTokens.length >= 1) ||
        (sameCity && isNameSimilar) ||
        distance <= 25;

      return isMatch ? { spot: item, distance } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.distance - b.distance);
}
