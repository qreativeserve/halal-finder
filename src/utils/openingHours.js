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

const DAY_INDEX_MAP = {
  sun: 0,
  sunday: 0,
  minggu: 0,
  ahad: 0,
  mon: 1,
  monday: 1,
  senin: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  selasa: 2,
  wed: 3,
  wednesday: 3,
  rabu: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  kamis: 4,
  fri: 5,
  friday: 5,
  jumat: 5,
  "jum'at": 5,
  sat: 6,
  saturday: 6,
  sabtu: 6,
};

const WEEKDAY_SHORT_TO_INDEX = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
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

  const numLng = Number(lng);
  const estOffset = Number.isFinite(numLng)
    ? Math.max(-12, Math.min(14, Math.round(numLng / 15)))
    : 0;
  return { iana: null, offsetHours: estOffset };
}

function getLocalDayAndMinutes({ country, city, lng } = {}, now = new Date()) {
  const tzInfo = resolveTimeZone(country, city, lng);

  if (tzInfo.iana) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tzInfo.iana,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);

      const weekday = parts.find((p) => p.type === 'weekday')?.value;
      const hourStr = parts.find((p) => p.type === 'hour')?.value;
      const minStr = parts.find((p) => p.type === 'minute')?.value;

      const dayIdx = WEEKDAY_SHORT_TO_INDEX[weekday] ?? now.getDay();
      const hour = Number(hourStr) === 24 ? 0 : Number(hourStr);
      const minute = Number(minStr);

      if (Number.isFinite(hour) && Number.isFinite(minute)) {
        return { dayIdx, minutes: hour * 60 + minute };
      }
    } catch {
      // Fallback ke offset
    }
  }

  const offset = tzInfo.offsetHours ?? 0;
  const shifted = new Date(now.getTime() + offset * 3600 * 1000);
  return {
    dayIdx: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

function toMinutes(hourRaw, minRaw, ampmRaw) {
  let h = Number(hourRaw);
  const m = minRaw ? Number(minRaw) : 0;
  if (!Number.isFinite(h) || !Number.isFinite(m) || m < 0 || m > 59) {
    return null;
  }

  const ampm = (ampmRaw || '').toLowerCase();
  if (ampm === 'pm' && h < 12) h += 12;
  if (ampm === 'am' && h === 12) h = 0;

  if (h === 24 && m === 0) return 24 * 60;
  if (h < 0 || h > 23) return null;
  return h * 60 + m;
}

function parseTimeRanges(text) {
  const ranges = [];
  const regex =
    /(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?\s*[-–—~to]+\s*(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/gi;
  let match;
  while ((match = regex.exec(text)) !== null) {
    const start = toMinutes(match[1], match[2], match[3]);
    const end = toMinutes(match[4], match[5], match[6]);
    if (start !== null && end !== null) {
      ranges.push({ start, end });
    }
  }
  return ranges;
}

function expandDayRange(startDay, endDay) {
  const days = [];
  let cur = startDay;
  for (let i = 0; i < 7; i++) {
    days.push(cur);
    if (cur === endDay) break;
    cur = (cur + 1) % 7;
  }
  return days;
}

function extractDaysFromSegment(segment) {
  const lower = segment.toLowerCase();
  if (/\b(daily|every\s*day|setiap\s*hari)\b/.test(lower)) {
    return [0, 1, 2, 3, 4, 5, 6];
  }

  const matchedDays = new Set();
  const rangeRegex =
    /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|minggu|ahad|senin|selasa|rabu|kamis|jumat|jum'at|sabtu)\s*[-–—to]+\s*(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|minggu|ahad|senin|selasa|rabu|kamis|jumat|jum'at|sabtu)\b/gi;

  let m;
  while ((m = rangeRegex.exec(lower)) !== null) {
    const d1 = DAY_INDEX_MAP[m[1].toLowerCase()];
    const d2 = DAY_INDEX_MAP[m[2].toLowerCase()];
    if (d1 !== undefined && d2 !== undefined) {
      for (const d of expandDayRange(d1, d2)) {
        matchedDays.add(d);
      }
    }
  }

  const singleRegex =
    /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?|minggu|ahad|senin|selasa|rabu|kamis|jumat|jum'at|sabtu)\b/gi;
  while ((m = singleRegex.exec(lower)) !== null) {
    const d = DAY_INDEX_MAP[m[1].toLowerCase()];
    if (d !== undefined) matchedDays.add(d);
  }

  return Array.from(matchedDays);
}

const UNKNOWN_STATUS = { status: 'unknown', labelEn: '', labelId: '' };
const OPEN_STATUS = { status: 'open', labelEn: 'Open', labelId: 'Buka' };
const CLOSED_STATUS = { status: 'closed', labelEn: 'Closed', labelId: 'Tutup' };

export function getOpenStatus(openingHours, location = {}, now = new Date()) {
  try {
    if (!openingHours || typeof openingHours !== 'string') return UNKNOWN_STATUS;
    const trimmed = openingHours.trim();
    if (!trimmed || trimmed === '-' || /^n\/a$/i.test(trimmed)) {
      return UNKNOWN_STATUS;
    }

    if (
      /24\s*\/\s*7|24\s*(hours?|hrs?|jam)|open\s*24|buka\s*24/i.test(trimmed)
    ) {
      return OPEN_STATUS;
    }

    const { dayIdx, minutes } = getLocalDayAndMinutes(location, now);
    const segments = trimmed
      .split(/[;|\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let todayMatchedAnySegment = false;
    let parsedRangesForToday = [];
    let anyDaySpecificSegment = false;
    let genericRanges = [];

    for (const seg of segments) {
      const segDays = extractDaysFromSegment(seg);
      const isClosedSeg = /\b(closed|tutup|libur|off)\b/i.test(seg);
      const segRanges = parseTimeRanges(seg);

      if (segDays.length > 0) {
        anyDaySpecificSegment = true;
        if (segDays.includes(dayIdx)) {
          todayMatchedAnySegment = true;
          if (isClosedSeg && segRanges.length === 0) {
            return CLOSED_STATUS;
          }
          parsedRangesForToday = parsedRangesForToday.concat(segRanges);
        }
      } else {
        if (isClosedSeg && segRanges.length === 0) {
          return CLOSED_STATUS;
        }
        genericRanges = genericRanges.concat(segRanges);
      }
    }

    const effectiveRanges = todayMatchedAnySegment
      ? parsedRangesForToday
      : anyDaySpecificSegment
        ? genericRanges
        : genericRanges;

    if (effectiveRanges.length === 0) {
      if (anyDaySpecificSegment && !todayMatchedAnySegment) {
        return CLOSED_STATUS;
      }
      return UNKNOWN_STATUS;
    }

    for (const { start, end } of effectiveRanges) {
      if (end <= start) {
        if (minutes >= start || minutes < end) return OPEN_STATUS;
      } else if (minutes >= start && minutes < end) {
        return OPEN_STATUS;
      }
    }

    return CLOSED_STATUS;
  } catch {
    return UNKNOWN_STATUS;
  }
}

export function isLateNightOr24H(openingHours) {
  if (!openingHours || typeof openingHours !== 'string') return false;
  const trimmed = openingHours.trim();
  if (!trimmed) return false;

  if (/24\s*\/\s*7|24\s*(hours?|hrs?|jam)|open\s*24|buka\s*24/i.test(trimmed)) {
    return true;
  }

  const ranges = parseTimeRanges(trimmed);
  return ranges.some(({ start, end }) => end <= start || end >= 23 * 60);
}

function collectSpotText(spot) {
  if (!spot) return '';
  const parts = [
    spot.name,
    typeof spot.cuisine === 'object' ? spot.cuisine?.en : spot.cuisine,
    typeof spot.cuisine === 'object' ? spot.cuisine?.id : '',
    Array.isArray(spot.tags) ? spot.tags.join(' ') : spot.tags,
    spot.notes,
    spot.description,
    typeof spot.verificationNote === 'object'
      ? spot.verificationNote?.en
      : spot.verificationNote,
    typeof spot.verificationNote === 'object'
      ? spot.verificationNote?.id
      : '',
  ];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

export function matchesAlcoholFree(spot) {
  if (!spot) return false;
  const text = collectSpotText(spot);

  if (
    /\b(alcohol[-\s]?free|no\s*alcohol|zero\s*alcohol|bebas\s*alkohol|tanpa\s*alkohol)\b/i.test(
      text
    )
  ) {
    return true;
  }

  const isTrustedHalal =
    spot.halalStatus === 'certified' || spot.halalStatus === 'muslim_owned';
  if (!isTrustedHalal) return false;

  const mentionsAlcohol =
    /\b(serves?\s*alcohol|alcohol\s*(served|available)|bar|pub|beer|wine|sake|izakaya|cocktail)\b/i.test(
      text
    );
  return !mentionsAlcohol;
}

export function matchesVegetarianFriendly(spot) {
  if (!spot) return false;
  const text = collectSpotText(spot);

  if (
    /\b(vegan|vegetarian|plant[-\s]?based|veggie|ramah\s*vegetarian)\b/i.test(
      text
    )
  ) {
    return true;
  }

  return /\b(salad|falafel|indian|mediterranean|middle\s*eastern|hummus|tofu)\b/i.test(
    text
  );
}
