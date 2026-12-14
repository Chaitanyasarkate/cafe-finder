/**
 * Reactive state store for Cafe Finder (100% live GPS + Google Places).
 * Manages userLocation, searchCenter, radiusMeters, cafes, savedCafes (localStorage),
 * selectedCafe, travelMode, filters, and live-tracking/permission flags.
 */

import { isWorkFriendlyCafe } from '../utils/vibeScanner.js';

const SAVED_CAFES_STORAGE_KEY = 'cafe_finder_saved_cafes_v1';
const VIBE_CHECKS_STORAGE_KEY = 'cafe_finder_vibe_checks_v1';
const COFFEE_LOG_STORAGE_KEY = 'cafe_finder_coffee_log_v1';
const THEME_STORAGE_KEY = 'cafe_finder_theme_v1';

function loadJsonStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function loadSavedCafesFromStorage() {
  const parsed = loadJsonStorage(SAVED_CAFES_STORAGE_KEY, []);
  return Array.isArray(parsed) ? parsed : [];
}

function loadVibeChecksFromStorage() {
  const parsed = loadJsonStorage(VIBE_CHECKS_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function loadCoffeeLogFromStorage() {
  const parsed = loadJsonStorage(COFFEE_LOG_STORAGE_KEY, {});
  return parsed && typeof parsed === 'object' ? parsed : {};
}

function loadThemeFromStorage() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

function persistJsonStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

const initialState = {
  userLocation: null, // { lat, lng, label }
  searchCenter: null, // { lat, lng }
  searchAreaLabel: null,
  radiusMeters: 2000, // 1000 | 2000 | 5000
  locationStatus: 'prompting', // 'prompting' | 'granted' | 'blocked'
  locationMessage: '',
  isLiveTracking: false,
  theme: loadThemeFromStorage(),
  activeTab: 'nearby', // 'nearby' | 'saved' | 'log'
  cafes: [],
  savedCafes: loadSavedCafesFromStorage(),
  vibeChecks: loadVibeChecksFromStorage(),
  coffeeLog: loadCoffeeLogFromStorage(),
  crawlCafes: [], // max 4 cafes
  crawlRouteInfo: null,
  isCrawlLoading: false,
  meetMiddle: null, // null | { locA, locB, midpoint }
  apiError: null, // null | { type: 'quota' | 'network' | 'config', message: string }
  selectedCafe: null,
  isDetailOpen: false,
  cafeDetails: null,
  isDetailsLoading: false,
  aiSummary: null,
  isAiSummaryLoading: false,
  aiSearchEnabled: false,
  isAiParsing: false,
  routeInfo: null,
  isRouteLoading: false,
  travelMode: 'walking', // 'walking' | 'driving' | 'transit'
  filters: {
    query: '',
    openNow: false,
    minRating: 0, // 0 (All) | 3.5 | 4.0 | 4.5
    workFromCafe: false,
    vibeKeywords: [],
    amenities: [],
  },
  isLoading: true,
  isSidebarCollapsed: false,
};

let state = structuredClone(initialState);
const listeners = new Set();

export function getState() {
  return state;
}

export function setState(updater) {
  const patch = typeof updater === 'function' ? updater(state) : updater;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener(state));
}

export function updateFilters(filterPatch) {
  setState((prev) => ({
    filters: { ...prev.filters, ...filterPatch },
  }));
}

export function resetFilters() {
  setState({
    filters: {
      query: '',
      openNow: false,
      minRating: 0,
      workFromCafe: false,
      vibeKeywords: [],
      amenities: [],
    },
  });
}

export function setTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore
  }
  setState({ theme: next });
}

export function setCafeVibeCheck(cafeId, vibe) {
  if (!cafeId) return;
  setState((prev) => {
    const next = { ...prev.vibeChecks };
    if (!vibe || next[cafeId] === vibe) {
      delete next[cafeId];
    } else {
      next[cafeId] = vibe;
    }
    persistJsonStorage(VIBE_CHECKS_STORAGE_KEY, next);
    return { vibeChecks: next };
  });
}

export function isCafeSaved(cafeId, currentState = state) {
  return currentState.savedCafes.some((c) => c.id === cafeId);
}

export function toggleSavedCafe(cafe) {
  if (!cafe?.id) return;
  setState((prev) => {
    const exists = prev.savedCafes.some((c) => c.id === cafe.id);
    const nextSaved = exists
      ? prev.savedCafes.filter((c) => c.id !== cafe.id)
      : [cafe, ...prev.savedCafes];
    persistJsonStorage(SAVED_CAFES_STORAGE_KEY, nextSaved);
    return { savedCafes: nextSaved };
  });
}

export function isCafeVisited(cafeId, currentState = state) {
  return Boolean(currentState.coffeeLog?.[cafeId]);
}

export function toggleVisitedCafe(cafe) {
  if (!cafe?.id) return;
  setState((prev) => {
    const next = { ...prev.coffeeLog };
    if (next[cafe.id]) {
      delete next[cafe.id];
    } else {
      next[cafe.id] = {
        cafe,
        visitedAt: new Date().toISOString(),
        notes: '',
      };
    }
    persistJsonStorage(COFFEE_LOG_STORAGE_KEY, next);
    return { coffeeLog: next };
  });
}

export function updateCoffeeLogNote(cafe, notes) {
  if (!cafe?.id) return;
  setState((prev) => {
    const existing = prev.coffeeLog[cafe.id];
    const next = {
      ...prev.coffeeLog,
      [cafe.id]: {
        cafe,
        visitedAt: existing?.visitedAt ?? new Date().toISOString(),
        notes,
      },
    };
    persistJsonStorage(COFFEE_LOG_STORAGE_KEY, next);
    return { coffeeLog: next };
  });
}

export function toggleCrawlCafe(cafe) {
  if (!cafe?.id) return;
  setState((prev) => {
    const exists = prev.crawlCafes.some((c) => c.id === cafe.id);
    if (exists) {
      return {
        crawlCafes: prev.crawlCafes.filter((c) => c.id !== cafe.id),
        crawlRouteInfo: null,
      };
    }
    if (prev.crawlCafes.length >= 4) {
      return {};
    }
    return {
      crawlCafes: [...prev.crawlCafes, cafe],
      crawlRouteInfo: null,
    };
  });
}

export function clearCrawlCafes() {
  setState({ crawlCafes: [], crawlRouteInfo: null });
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Haversine distance in meters between two { lat, lng } points.
 */
export function calculateDistanceMeters(origin, target) {
  if (!origin || !target) return 0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(target.lat - origin.lat);
  const dLng = toRad(target.lng - origin.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(origin.lat)) * Math.cos(toRad(target.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export function formatDistance(meters) {
  if (meters == null || Number.isNaN(meters)) return 'Nearby';
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

/**
 * Recalculates distanceMeters and formatted distance for a list of cafes relative to userLocation.
 */
export function recalculateCafeDistances(cafes, userLocation) {
  if (!userLocation || !Array.isArray(cafes)) return cafes;
  return cafes.map((cafe) => {
    if (!cafe.coordinates) return cafe;
    const distanceMeters = calculateDistanceMeters(userLocation, cafe.coordinates);
    return {
      ...cafe,
      distanceMeters,
      distance: formatDistance(distanceMeters),
    };
  });
}

/**
 * Computes cafes matching active tab, search query, open status, rating, amenities, and radius.
 */
export function getFilteredCafes(currentState = state) {
  const {
    activeTab,
    cafes,
    savedCafes,
    coffeeLog,
    vibeChecks,
    filters,
    radiusMeters,
    searchAreaLabel,
  } = currentState;

  let source = cafes;
  if (activeTab === 'saved') {
    source = savedCafes;
  } else if (activeTab === 'log') {
    source = Object.values(coffeeLog ?? {})
      .sort((a, b) => new Date(b.visitedAt) - new Date(a.visitedAt))
      .map((entry) => ({
        ...entry.cafe,
        logEntry: { visitedAt: entry.visitedAt, notes: entry.notes },
      }));
  }

  const query = filters.query.trim().toLowerCase();

  const filtered = source.filter((cafe) => {
    if (filters.openNow && !cafe.isOpen) return false;
    if (filters.minRating > 0 && cafe.rating < filters.minRating) return false;
    if (filters.workFromCafe && !isWorkFriendlyCafe(cafe)) return false;
    if (
      activeTab === 'nearby' &&
      !searchAreaLabel &&
      typeof cafe.distanceMeters === 'number' &&
      cafe.distanceMeters > radiusMeters
    ) {
      return false;
    }

    if (filters.amenities.length > 0) {
      const hasAll = filters.amenities.every((item) => (cafe.amenities ?? []).includes(item));
      if (!hasAll) return false;
    }

    const searchable = [
      cafe.name,
      cafe.neighborhood,
      cafe.address,
      vibeChecks?.[cafe.id] ?? '',
      ...(cafe.vibeTags ?? []),
      ...(cafe.amenities ?? []),
      ...(cafe.reviews ?? []).map((r) => r.text ?? ''),
    ]
      .join(' ')
      .toLowerCase();

    if (filters.vibeKeywords?.length > 0) {
      const matchesAny = filters.vibeKeywords.some((kw) =>
        searchable.includes(String(kw).toLowerCase())
      );
      if (!matchesAny) return false;
    }

    if (query && !searchable.includes(query)) {
      return false;
    }

    return true;
  });

  if (filters.workFromCafe) {
    return [...filtered].sort((a, b) => (b.vibeTags?.length ?? 0) - (a.vibeTags?.length ?? 0));
  }

  return filtered;
}
