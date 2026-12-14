import {
  getState,
  setState,
  updateFilters,
  resetFilters,
  setTheme,
  setCafeVibeCheck,
  toggleSavedCafe,
  isCafeSaved,
  toggleVisitedCafe,
  updateCoffeeLogNote,
  isCafeVisited,
  toggleCrawlCafe,
  clearCrawlCafes,
  recalculateCafeDistances,
  subscribe,
  getFilteredCafes,
} from './state/store.js';
import { renderCafeList, scrollToCafeCard } from './components/CafeList.js';
import { renderCafeDetail } from './components/CafeDetail.js';
import { renderCrawlTray } from './components/CrawlTray.js';
import {
  requestUserLocation,
  watchUserLocation,
  stopWatchingLocation,
  createGoogleMapController,
} from './mapService.js';
import { scanVibeTags } from './utils/vibeScanner.js';
import {
  isGeminiConfigured,
  summarizeReviewsWithGemini,
  parseNaturalLanguageSearch,
} from './services/geminiService.js';

const dom = {
  app: document.getElementById('app'),
  sidebar: document.getElementById('sidebar'),
  userLocationLabel: document.getElementById('user-location-label'),
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  themeToggleIcon: document.getElementById('theme-toggle-icon'),
  collapseBtn: document.getElementById('sidebar-collapse-btn'),
  expandBtn: document.getElementById('sidebar-expand-btn'),
  searchInput: document.getElementById('search-input'),
  searchClearBtn: document.getElementById('search-clear-btn'),
  aiSearchToggle: document.getElementById('ai-search-toggle'),
  sidebarTabs: document.getElementById('sidebar-tabs'),
  savedCountBadge: document.getElementById('saved-count-badge'),
  logCountBadge: document.getElementById('log-count-badge'),
  useLocationBtn: document.getElementById('use-location-btn'),
  liveTrackToggle: document.getElementById('live-track-toggle'),
  workModeToggle: document.getElementById('work-mode-toggle'),
  meetMiddleBtn: document.getElementById('meet-middle-btn'),
  openNowToggle: document.getElementById('open-now-toggle'),
  ratingFilter: document.getElementById('rating-filter'),
  radiusFilter: document.getElementById('radius-filter'),
  filterChips: document.getElementById('filter-chips'),
  resultsCount: document.getElementById('results-count'),
  resetFiltersBtn: document.getElementById('reset-filters-btn'),
  cafeList: document.getElementById('cafe-list'),
  crawlTray: document.getElementById('crawl-tray'),
  detailDrawer: document.getElementById('detail-drawer'),
  mapContainer: document.getElementById('map-container'),
  locationBanner: document.getElementById('location-banner'),
  locationBannerText: document.getElementById('location-banner-text'),
  searchAreaBtn: document.getElementById('search-area-btn'),
  recenterBtn: document.getElementById('recenter-btn'),
  permissionPrompt: document.getElementById('location-permission-prompt'),
  permissionTitle: document.getElementById('permission-title'),
  permissionMessage: document.getElementById('permission-message'),
  retryLocationBtn: document.getElementById('retry-location-btn'),
  lightbox: document.getElementById('photo-lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxClose: document.getElementById('lightbox-close'),
  lightboxPrev: document.getElementById('lightbox-prev'),
  lightboxNext: document.getElementById('lightbox-next'),
  lightboxCounter: document.getElementById('lightbox-counter'),
  meetMiddleModal: document.getElementById('meet-middle-modal'),
  middleCloseBtn: document.getElementById('middle-close-btn'),
  middleLocA: document.getElementById('middle-loc-a'),
  middleLocB: document.getElementById('middle-loc-b'),
  middleUseGpsA: document.getElementById('middle-use-gps-a'),
  middleError: document.getElementById('middle-error'),
  middleClearBtn: document.getElementById('middle-clear-btn'),
  middleFindBtn: document.getElementById('middle-find-btn'),
};

let googleMapController = null;
let locationWatchId = null;
let lightboxState = { photos: [], index: 0 };
let middleDraft = { locA: null, locB: null };

function debounce(fn, delayMs = 250) {
  let timerId = null;
  return (...args) => {
    clearTimeout(timerId);
    timerId = setTimeout(() => fn(...args), delayMs);
  };
}

function hasActiveFilters(filters) {
  return (
    Boolean(filters.query.trim()) ||
    filters.openNow ||
    filters.minRating > 0 ||
    filters.workFromCafe ||
    (filters.vibeKeywords?.length ?? 0) > 0 ||
    filters.amenities.length > 0
  );
}

function openLightbox(photos, index = 0) {
  if (!photos?.length) return;
  lightboxState = { photos, index };
  updateLightboxView();
  dom.lightbox.classList.remove('hidden');
}

function closeLightbox() {
  dom.lightbox.classList.add('hidden');
}

function updateLightboxView() {
  const { photos, index } = lightboxState;
  if (!photos.length) return;
  dom.lightboxImg.src = photos[index];
  dom.lightboxCounter.textContent = `${index + 1} / ${photos.length}`;
}

function stepLightbox(delta) {
  const { photos, index } = lightboxState;
  if (!photos.length) return;
  lightboxState.index = (index + delta + photos.length) % photos.length;
  updateLightboxView();
}

function syncThemeUI(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  dom.themeToggleIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
}

function syncFilterUI(state) {
  const {
    filters,
    radiusMeters,
    activeTab,
    savedCafes,
    coffeeLog,
    isLiveTracking,
    aiSearchEnabled,
    isAiParsing,
  } = state;

  dom.savedCountBadge.textContent = String(savedCafes.length);
  dom.logCountBadge.textContent = String(Object.keys(coffeeLog ?? {}).length);
  dom.sidebarTabs.querySelectorAll('.tab-btn').forEach((btn) => {
    const active = btn.dataset.tab === activeTab;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  dom.searchClearBtn.classList.toggle('hidden', !filters.query);
  dom.resetFiltersBtn.classList.toggle('hidden', !hasActiveFilters(filters));

  const geminiReady = isGeminiConfigured();
  dom.aiSearchToggle.classList.toggle('hidden', !geminiReady);
  dom.aiSearchToggle.classList.toggle('is-active', aiSearchEnabled);
  dom.aiSearchToggle.setAttribute('aria-pressed', String(aiSearchEnabled));
  dom.aiSearchToggle.textContent = isAiParsing ? '✨ ...' : '✨ AI';

  dom.searchInput.placeholder = aiSearchEnabled
    ? 'Ask AI: "quiet cafe with outdoor seating open now"...'
    : 'Search neighborhood, city, or cafe...';

  dom.openNowToggle.checked = filters.openNow;
  dom.workModeToggle.checked = filters.workFromCafe;
  dom.liveTrackToggle.checked = isLiveTracking;
  dom.radiusFilter.value = String(radiusMeters);

  dom.ratingFilter.querySelectorAll('.seg-btn').forEach((btn) => {
    const val = Number(btn.dataset.minRating);
    btn.classList.toggle('is-active', filters.minRating === val);
  });

  dom.filterChips.querySelectorAll('.chip').forEach((chip) => {
    const amenityKey = chip.dataset.amenity;
    if (amenityKey) {
      chip.classList.toggle('is-active', filters.amenities.includes(amenityKey));
    }
  });
}

async function updateDirectionsForSelectedCafe(cafe, travelMode) {
  if (!cafe) return;
  const { userLocation } = getState();
  if (!userLocation) return;

  setState({ isRouteLoading: true });

  let routeInfo = null;
  if (googleMapController && cafe.coordinates) {
    routeInfo = await googleMapController.drawDirections(
      userLocation,
      cafe.coordinates,
      travelMode
    );
  }

  if (getState().selectedCafe?.id !== cafe.id) return;

  setState({
    routeInfo,
    isRouteLoading: false,
  });
}

async function openCafeDetail(cafe) {
  if (!cafe) return;
  const { travelMode } = getState();
  const geminiReady = isGeminiConfigured();

  setState({
    selectedCafe: cafe,
    isDetailOpen: true,
    isDetailsLoading: true,
    isRouteLoading: true,
    cafeDetails: null,
    aiSummary: null,
    isAiSummaryLoading: geminiReady,
    routeInfo: null,
    isSidebarCollapsed: false,
  });

  if (googleMapController) {
    googleMapController.panToCafe(cafe);
  }

  requestAnimationFrame(() => {
    scrollToCafeCard(dom.cafeList, cafe.id);
  });

  const detailsPromise = googleMapController
    ? googleMapController.fetchPlaceDetails(cafe.id, getState().userLocation)
    : Promise.resolve(null);

  const [fetchedDetails] = await Promise.all([
    detailsPromise,
    updateDirectionsForSelectedCafe(cafe, travelMode),
  ]);

  if (getState().selectedCafe?.id !== cafe.id) return;

  // Enrich vibeTags if detail reviews surfaced additional keywords
  const mergedReviews = fetchedDetails?.reviews?.length
    ? fetchedDetails.reviews
    : cafe.reviews ?? [];
  const enrichedTags = Array.from(
    new Set([...(cafe.vibeTags ?? []), ...scanVibeTags(mergedReviews, cafe.name)])
  );
  const updatedCafe = { ...cafe, vibeTags: enrichedTags };

  setState({
    selectedCafe: updatedCafe,
    cafeDetails: fetchedDetails,
    isDetailsLoading: false,
  });

  if (geminiReady) {
    try {
      const summary = await summarizeReviewsWithGemini(cafe.id, cafe.name, mergedReviews);
      if (getState().selectedCafe?.id === cafe.id) {
        setState({ aiSummary: summary, isAiSummaryLoading: false });
      }
    } catch {
      if (getState().selectedCafe?.id === cafe.id) {
        setState({ aiSummary: null, isAiSummaryLoading: false });
      }
    }
  }
}

function handleBackToResults() {
  if (googleMapController) {
    googleMapController.clearDirections();
  }
  setState({
    isDetailOpen: false,
    selectedCafe: null,
    cafeDetails: null,
    aiSummary: null,
    isAiSummaryLoading: false,
    routeInfo: null,
    isDetailsLoading: false,
    isRouteLoading: false,
  });
}

async function handleTravelModeChange(travelMode) {
  const { selectedCafe } = getState();
  setState({ travelMode });
  if (selectedCafe) {
    await updateDirectionsForSelectedCafe(selectedCafe, travelMode);
  }
}

async function handleAiNaturalSearch(rawQuery) {
  if (!rawQuery?.trim() || !isGeminiConfigured()) return;

  setState({ isAiParsing: true });
  try {
    const parsed = await parseNaturalLanguageSearch(rawQuery);
    if (!parsed) {
      setState({ isAiParsing: false });
      return;
    }

    const nextRadius = parsed.radius ?? getState().radiusMeters;
    const radiusChanged = nextRadius !== getState().radiusMeters;

    setState((prev) => ({
      isAiParsing: false,
      radiusMeters: nextRadius,
      activeTab: 'nearby',
      filters: {
        ...prev.filters,
        query: '',
        minRating: parsed.minRating,
        openNow: parsed.openNow,
        workFromCafe: parsed.workFromCafe,
        vibeKeywords: parsed.vibeKeywords,
      },
    }));

    if (radiusChanged && getState().searchCenter) {
      await fetchCafesForCenter(getState().searchCenter, nextRadius);
    }
  } catch {
    setState({ isAiParsing: false });
  }
}

function render(state) {
  const filteredCafes = getFilteredCafes(state);

  syncThemeUI(state.theme);

  if (state.searchAreaLabel) {
    dom.userLocationLabel.textContent = `Searching: ${state.searchAreaLabel}`;
  } else if (state.userLocation) {
    dom.userLocationLabel.textContent = `GPS: ${state.userLocation.label}`;
  } else if (state.locationStatus === 'blocked') {
    dom.userLocationLabel.textContent = 'Location access required';
  } else {
    dom.userLocationLabel.textContent = 'Acquiring high-accuracy GPS...';
  }

  dom.app.classList.toggle('sidebar-collapsed', state.isSidebarCollapsed);
  dom.expandBtn.classList.toggle('hidden', !state.isSidebarCollapsed);

  const showPermissionOverlay =
    state.locationStatus === 'blocked' || state.apiError?.type === 'config';
  dom.permissionPrompt.classList.toggle('hidden', !showPermissionOverlay);
  if (showPermissionOverlay) {
    if (state.apiError?.type === 'config') {
      dom.permissionTitle.textContent = 'Google Maps API Key Required';
      dom.permissionMessage.textContent = state.apiError.message;
    } else {
      dom.permissionTitle.textContent = 'Location Access Required';
      dom.permissionMessage.textContent = state.locationMessage;
    }
  }

  if (state.locationStatus === 'blocked') {
    dom.resultsCount.textContent = 'Waiting for location permission...';
  } else if (state.isLoading) {
    dom.resultsCount.textContent = 'Searching live cafes nearby...';
  } else {
    const noun = filteredCafes.length === 1 ? 'cafe' : 'cafes';
    if (state.activeTab === 'saved') {
      dom.resultsCount.textContent = `${filteredCafes.length} saved ${noun}`;
    } else if (state.activeTab === 'log') {
      dom.resultsCount.textContent = `${filteredCafes.length} visited ${noun}`;
    } else {
      const km = (state.radiusMeters / 1000).toFixed(0);
      dom.resultsCount.textContent = `${filteredCafes.length} ${noun} within ${km} km`;
    }
  }

  syncFilterUI(state);

  const savedCafeIds = new Set(state.savedCafes.map((c) => c.id));
  const crawlCafeIds = new Set(state.crawlCafes.map((c) => c.id));
  const visitedCafeIds = new Set(Object.keys(state.coffeeLog ?? {}));

  renderCafeList(dom.cafeList, {
    cafes: filteredCafes,
    savedCafeIds,
    crawlCafeIds,
    visitedCafeIds,
    vibeChecks: state.vibeChecks,
    selectedCafe: state.selectedCafe,
    travelMode: state.travelMode,
    isLoading: state.isLoading,
    locationStatus: state.locationStatus,
    locationMessage: state.locationMessage,
    activeTab: state.activeTab,
    hasFilters: hasActiveFilters(state.filters),
    apiError: state.activeTab === 'nearby' ? state.apiError : null,
    onSelect: openCafeDetail,
    onToggleSave: toggleSavedCafe,
    onToggleCrawl: toggleCrawlCafe,
    onResetFilters: handleResetAllFilters,
    onRetryLocation: initLocationAndMap,
    onRetry: handleSearchThisArea,
  });

  renderCrawlTray(dom.crawlTray, {
    crawlCafes: state.crawlCafes,
    crawlRouteInfo: state.crawlRouteInfo,
    isCrawlLoading: state.isCrawlLoading,
    travelMode: state.travelMode,
    onRemoveStop: (id) => {
      const target = getState().crawlCafes.find((c) => c.id === id);
      if (target) toggleCrawlCafe(target);
    },
    onClear: () => {
      googleMapController?.clearDirections();
      clearCrawlCafes();
    },
    onOptimize: handleOptimizeCrawl,
  });

  renderCafeDetail(dom.detailDrawer, {
    cafe: state.isDetailOpen ? state.selectedCafe : null,
    isSaved: state.selectedCafe ? isCafeSaved(state.selectedCafe.id, state) : false,
    isVisited: state.selectedCafe ? isCafeVisited(state.selectedCafe.id, state) : false,
    isInCrawl: state.selectedCafe ? crawlCafeIds.has(state.selectedCafe.id) : false,
    coffeeLogNote: state.selectedCafe
      ? state.coffeeLog?.[state.selectedCafe.id]?.notes ?? ''
      : '',
    selectedVibeCheck: state.selectedCafe
      ? state.vibeChecks?.[state.selectedCafe.id] ?? null
      : null,
    details: state.cafeDetails,
    isDetailsLoading: state.isDetailsLoading,
    aiSummary: state.aiSummary,
    isAiSummaryLoading: state.isAiSummaryLoading,
    aiEnabled: isGeminiConfigured(),
    travelMode: state.travelMode,
    routeInfo: state.routeInfo,
    isRouteLoading: state.isRouteLoading,
    onClose: handleBackToResults,
    onToggleSave: toggleSavedCafe,
    onToggleVisited: toggleVisitedCafe,
    onSaveLogNote: updateCoffeeLogNote,
    onToggleCrawl: toggleCrawlCafe,
    onSelectVibeCheck: setCafeVibeCheck,
    onTravelModeChange: handleTravelModeChange,
    onOpenLightbox: openLightbox,
  });

  if (googleMapController) {
    googleMapController.syncCafeMarkers(filteredCafes, state.selectedCafe, openCafeDetail);
  }
}

async function fetchCafesForCenter(areaCenter, radiusMeters) {
  const { userLocation } = getState();
  if (!areaCenter || !googleMapController) {
    setState({ isLoading: false });
    return;
  }

  setState({ isLoading: true, apiError: null, selectedCafe: null, isDetailOpen: false });
  googleMapController.clearDirections();

  const res = await googleMapController.searchCafesInArea(
    areaCenter,
    radiusMeters,
    userLocation ?? areaCenter
  );

  setState({
    searchCenter: areaCenter,
    cafes: res?.cafes ?? [],
    apiError: res?.error ?? null,
    isLoading: false,
  });
}

async function handleSearchThisArea() {
  const state = getState();
  if (!googleMapController) return;
  const areaCenter = googleMapController.getCenter();
  dom.locationBanner.classList.add('hidden');
  await fetchCafesForCenter(areaCenter, state.radiusMeters);
}

async function handleOptimizeCrawl() {
  const { userLocation, crawlCafes, travelMode } = getState();
  if (!googleMapController || crawlCafes.length < 2) return;

  setState({ isCrawlLoading: true });
  const routeInfo = await googleMapController.drawOptimizedCrawlRoute(
    userLocation,
    crawlCafes,
    travelMode
  );
  setState({ crawlRouteInfo: routeInfo, isCrawlLoading: false });
}

function openMeetMiddleModal() {
  dom.middleError.classList.add('hidden');
  dom.meetMiddleModal.classList.remove('hidden');
}

function closeMeetMiddleModal() {
  dom.meetMiddleModal.classList.add('hidden');
}

async function handleFindMidpoint() {
  const { locA, locB } = middleDraft;
  if (!locA || !locB) {
    dom.middleError.textContent = 'Please select both starting locations from the suggestions.';
    dom.middleError.classList.remove('hidden');
    return;
  }

  const midpoint = {
    lat: (locA.lat + locB.lat) / 2,
    lng: (locA.lng + locB.lng) / 2,
  };

  closeMeetMiddleModal();
  googleMapController?.clearSearchAnchor();
  googleMapController?.setMeetMiddleMarkers(locA, locB, midpoint);
  setState({
    meetMiddle: { locA, locB, midpoint },
    searchAreaLabel: 'Midpoint (Meet in Middle)',
    activeTab: 'nearby',
  });
  await fetchCafesForCenter(midpoint, getState().radiusMeters);
}

function handleClearMidpoint() {
  middleDraft = { locA: null, locB: null };
  dom.middleLocA.value = '';
  dom.middleLocB.value = '';
  dom.middleError.classList.add('hidden');
  googleMapController?.clearMeetMiddleMarkers();
  setState({ meetMiddle: null, searchAreaLabel: null });
  closeMeetMiddleModal();
}

function handleResetAllFilters() {
  dom.searchInput.value = '';
  resetFilters();
}

async function handleRecenterOnMe() {
  setState({ locationStatus: 'prompting', isLoading: true });
  const result = await requestUserLocation();
  const { radiusMeters } = getState();

  if (!result.granted || !result.coords) {
    setState({
      locationStatus: 'blocked',
      locationMessage: result.message,
      isLoading: false,
    });
    return;
  }

  setState({
    userLocation: result.coords,
    searchCenter: { lat: result.coords.lat, lng: result.coords.lng },
    searchAreaLabel: null,
    locationStatus: 'granted',
    locationMessage: '',
  });

  if (googleMapController) {
    googleMapController.clearSearchAnchor();
    googleMapController.clearMeetMiddleMarkers();
    googleMapController.setUserLocation(result.coords, { pan: true });
    googleMapController.recenterOnUser(result.coords);
    await fetchCafesForCenter(result.coords, radiusMeters);
  } else {
    await initLocationAndMap();
  }
}

function handleLiveTrackToggle(enabled) {
  if (!enabled) {
    stopWatchingLocation(locationWatchId);
    locationWatchId = null;
    setState({ isLiveTracking: false });
    return;
  }

  setState({ isLiveTracking: true });
  locationWatchId = watchUserLocation(
    (coords) => {
      const prev = getState();
      const updatedCafes = recalculateCafeDistances(prev.cafes, coords);
      const updatedSaved = recalculateCafeDistances(prev.savedCafes, coords);
      const updatedSelected = prev.selectedCafe
        ? updatedCafes.find((c) => c.id === prev.selectedCafe.id) ?? prev.selectedCafe
        : null;

      setState({
        userLocation: coords,
        cafes: updatedCafes,
        savedCafes: updatedSaved,
        selectedCafe: updatedSelected,
      });

      googleMapController?.setUserLocation(coords, { pan: false });
    },
    (errorMessage) => {
      stopWatchingLocation(locationWatchId);
      locationWatchId = null;
      setState({
        isLiveTracking: false,
        locationStatus: 'blocked',
        locationMessage: errorMessage,
      });
    }
  );
}

function bindEvents() {
  dom.themeToggleBtn.addEventListener('click', () => {
    const nextTheme = getState().theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    googleMapController?.setTheme(nextTheme);
  });

  dom.collapseBtn.addEventListener('click', () => {
    setState({ isSidebarCollapsed: true });
  });

  dom.expandBtn.addEventListener('click', () => {
    setState({ isSidebarCollapsed: false });
  });

  dom.searchAreaBtn.addEventListener('click', handleSearchThisArea);
  dom.recenterBtn.addEventListener('click', handleRecenterOnMe);
  dom.useLocationBtn.addEventListener('click', handleRecenterOnMe);
  dom.retryLocationBtn.addEventListener('click', initLocationAndMap);

  // Meet in the Middle modal controls
  dom.meetMiddleBtn.addEventListener('click', openMeetMiddleModal);
  dom.middleCloseBtn.addEventListener('click', closeMeetMiddleModal);
  dom.middleFindBtn.addEventListener('click', handleFindMidpoint);
  dom.middleClearBtn.addEventListener('click', handleClearMidpoint);
  dom.middleUseGpsA.addEventListener('click', () => {
    const loc = getState().userLocation;
    if (!loc) return;
    middleDraft.locA = { lat: loc.lat, lng: loc.lng, label: 'My Location' };
    dom.middleLocA.value = `My Location (${loc.label})`;
  });
  dom.meetMiddleModal.addEventListener('click', (e) => {
    if (e.target === dom.meetMiddleModal) closeMeetMiddleModal();
  });

  dom.liveTrackToggle.addEventListener('change', (e) => {
    handleLiveTrackToggle(e.target.checked);
  });

  dom.aiSearchToggle.addEventListener('click', () => {
    setState((prev) => ({ aiSearchEnabled: !prev.aiSearchEnabled }));
    dom.searchInput.focus();
  });

  const debouncedSearch = debounce((value) => {
    if (!getState().aiSearchEnabled) {
      updateFilters({ query: value });
    }
  }, 250);

  dom.searchInput.addEventListener('input', (e) => {
    debouncedSearch(e.target.value);
  });

  dom.searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && getState().aiSearchEnabled) {
      e.preventDefault();
      handleAiNaturalSearch(dom.searchInput.value);
    }
  });

  dom.sidebarTabs.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('.tab-btn');
    if (!tabBtn) return;
    setState({ activeTab: tabBtn.dataset.tab });
  });

  dom.searchClearBtn.addEventListener('click', () => {
    dom.searchInput.value = '';
    updateFilters({ query: '', vibeKeywords: [] });
    dom.searchInput.focus();
  });

  dom.resetFiltersBtn.addEventListener('click', handleResetAllFilters);

  dom.openNowToggle.addEventListener('change', (e) => {
    updateFilters({ openNow: e.target.checked });
  });

  dom.workModeToggle.addEventListener('change', (e) => {
    updateFilters({ workFromCafe: e.target.checked });
  });

  dom.ratingFilter.addEventListener('click', (e) => {
    const btn = e.target.closest('.seg-btn');
    if (!btn) return;
    updateFilters({ minRating: Number(btn.dataset.minRating) });
  });

  dom.radiusFilter.addEventListener('change', async (e) => {
    const radiusMeters = Number(e.target.value);
    const { searchCenter } = getState();
    setState({ radiusMeters });
    if (searchCenter) {
      await fetchCafesForCenter(searchCenter, radiusMeters);
    }
  });

  dom.filterChips.addEventListener('click', (e) => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    const { amenity } = chip.dataset;
    if (!amenity) return;

    const { filters } = getState();
    const exists = filters.amenities.includes(amenity);
    const nextAmenities = exists
      ? filters.amenities.filter((a) => a !== amenity)
      : [...filters.amenities, amenity];
    updateFilters({ amenities: nextAmenities });
  });

  // Lightbox controls
  dom.lightboxClose.addEventListener('click', closeLightbox);
  dom.lightboxPrev.addEventListener('click', () => stepLightbox(-1));
  dom.lightboxNext.addEventListener('click', () => stepLightbox(1));
  dom.lightbox.addEventListener('click', (e) => {
    if (e.target === dom.lightbox) closeLightbox();
  });
  document.addEventListener('keydown', (e) => {
    if (dom.lightbox.classList.contains('hidden')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') stepLightbox(-1);
    if (e.key === 'ArrowRight') stepLightbox(1);
  });
}

async function initLocationAndMap() {
  setState({ locationStatus: 'prompting', isLoading: true, apiError: null });

  const locationResult = await requestUserLocation();
  if (!locationResult.granted || !locationResult.coords) {
    setState({
      userLocation: null,
      searchCenter: null,
      locationStatus: 'blocked',
      locationMessage: locationResult.message,
      cafes: [],
      isLoading: false,
    });
    return;
  }

  const center = locationResult.coords;
  setState({
    userLocation: center,
    searchCenter: { lat: center.lat, lng: center.lng },
    locationStatus: 'granted',
    locationMessage: '',
  });

  try {
    if (!googleMapController) {
      googleMapController = await createGoogleMapController(dom.mapContainer, {
        center,
        theme: getState().theme,
        onCenterMoved: () => {
          dom.locationBanner.classList.remove('hidden');
          dom.locationBannerText.textContent = 'Map moved. Search cafes in this area?';
        },
      });

      googleMapController.attachPlacesAutocomplete(
        dom.searchInput,
        async (selectedPlace) => {
          if (getState().aiSearchEnabled) return;
          dom.searchInput.value = '';
          updateFilters({ query: '' });
          googleMapController.clearMeetMiddleMarkers();
          googleMapController.setSearchAnchor(selectedPlace, selectedPlace.label);
          setState({
            searchAreaLabel: selectedPlace.label,
            meetMiddle: null,
            activeTab: 'nearby',
          });
          await fetchCafesForCenter(selectedPlace, getState().radiusMeters);
        },
        { shouldSuggest: () => !getState().aiSearchEnabled }
      );

      googleMapController.attachPlacesAutocomplete(dom.middleLocA, (place) => {
        middleDraft.locA = place;
      });
      googleMapController.attachPlacesAutocomplete(dom.middleLocB, (place) => {
        middleDraft.locB = place;
      });
    } else {
      googleMapController.setUserLocation(center, { pan: true });
    }
  } catch (err) {
    setState({
      apiError: {
        type: 'config',
        message: err.message,
      },
      isLoading: false,
    });
    return;
  }

  await fetchCafesForCenter(center, getState().radiusMeters);

  // Support ?cafeId=<place_id> deep-linking
  const deepLinkCafeId = new URLSearchParams(window.location.search).get('cafeId');
  if (deepLinkCafeId && googleMapController) {
    const existing = getState().cafes.find((c) => c.id === deepLinkCafeId);
    if (existing) {
      openCafeDetail(existing);
    } else {
      const fetched = await googleMapController.fetchPlaceDetails(deepLinkCafeId, center);
      if (fetched) {
        openCafeDetail(fetched);
      }
    }
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Service worker registration optional in dev
    });
  }
}

function init() {
  subscribe(render);
  bindEvents();
  render(getState());
  registerServiceWorker();
  initLocationAndMap();
}

init();
