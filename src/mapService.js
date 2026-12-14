import { MarkerClusterer } from '@googlemaps/markerclusterer';
import { calculateDistanceMeters, formatDistance } from './state/store.js';
import { scanVibeTags, formatPriceLevelInr } from './utils/vibeScanner.js';

let googleMapsLoadPromise = null;

const HIGH_ACCURACY_GEO_OPTIONS = {
  enableHighAccuracy: true,
  timeout: 10000,
  maximumAge: 0,
};

/**
 * Dynamically loads the Google Maps JavaScript API and imports `maps`, `places`, `marker`, and `routes`.
 */
export function loadGoogleMaps() {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;

  if (!apiKey || apiKey === 'your_api_key_here') {
    return Promise.reject(
      new Error(
        'Missing VITE_GOOGLE_MAPS_API_KEY in .env. Add a valid Google Maps API key with Maps JS, Places (New), and Directions enabled.'
      )
    );
  }

  if (window.google?.maps?.importLibrary) {
    return Promise.all([
      window.google.maps.importLibrary('maps'),
      window.google.maps.importLibrary('places'),
      window.google.maps.importLibrary('marker'),
      window.google.maps.importLibrary('routes'),
    ]).then(([mapsLib, placesLib, markerLib, routesLib]) => ({
      ...mapsLib,
      ...placesLib,
      ...markerLib,
      ...routesLib,
    }));
  }

  if (googleMapsLoadPromise) {
    return googleMapsLoadPromise;
  }

  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const callbackName = '__initCafeFinderGoogleMaps';
    window[callbackName] = async () => {
      delete window[callbackName];
      try {
        const [mapsLib, placesLib, markerLib, routesLib] = await Promise.all([
          window.google.maps.importLibrary('maps'),
          window.google.maps.importLibrary('places'),
          window.google.maps.importLibrary('marker'),
          window.google.maps.importLibrary('routes'),
        ]);
        resolve({ ...mapsLib, ...placesLib, ...markerLib, ...routesLib });
      } catch (err) {
        reject(err);
      }
    };

    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly&loading=async&callback=${callbackName}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      delete window[callbackName];
      googleMapsLoadPromise = null;
      reject(new Error('Failed to load Google Maps JavaScript API script.'));
    };
    document.head.appendChild(script);
  });

  return googleMapsLoadPromise;
}

function buildLocationErrorMessage(error) {
  if (!error) {
    return 'Unable to access your location. Please allow Location Access in browser settings and retry.';
  }
  if (error.code === error.PERMISSION_DENIED) {
    return 'Location permission is blocked. Please allow Location Access in your browser settings, then click "Retry Location".';
  }
  if (error.code === error.TIMEOUT) {
    return 'High-accuracy GPS request timed out. Please ensure location services are enabled and click "Retry Location".';
  }
  return 'Location is currently unavailable. Please enable device location services and click "Retry Location".';
}

/**
 * Requests the user's high-accuracy real-time coordinates via navigator.geolocation.getCurrentPosition.
 * Never falls back to fake coordinates.
 */
export function requestUserLocation() {
  if (!('geolocation' in navigator)) {
    return Promise.resolve({
      granted: false,
      reason: 'unsupported',
      message: 'Geolocation is not supported by this browser.',
      coords: null,
    });
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          granted: true,
          reason: 'granted',
          message: '',
          coords: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            label: `${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`,
          },
        });
      },
      (error) => {
        const reason =
          error.code === error.PERMISSION_DENIED
            ? 'denied'
            : error.code === error.TIMEOUT
              ? 'timeout'
              : 'unavailable';

        resolve({
          granted: false,
          reason,
          message: buildLocationErrorMessage(error),
          coords: null,
        });
      },
      HIGH_ACCURACY_GEO_OPTIONS
    );
  });
}

/**
 * Watches the user's real-time GPS position using navigator.geolocation.watchPosition.
 */
export function watchUserLocation(onUpdate, onError) {
  if (!('geolocation' in navigator)) {
    onError?.('Geolocation is not supported by this browser.');
    return null;
  }

  return navigator.geolocation.watchPosition(
    (position) => {
      onUpdate({
        lat: position.coords.latitude,
        lng: position.coords.longitude,
        label: `${position.coords.latitude.toFixed(4)}, ${position.coords.longitude.toFixed(4)}`,
      });
    },
    (error) => {
      onError?.(buildLocationErrorMessage(error));
    },
    HIGH_ACCURACY_GEO_OPTIONS
  );
}

export function stopWatchingLocation(watchId) {
  if (watchId != null && 'geolocation' in navigator) {
    navigator.geolocation.clearWatch(watchId);
  }
}

function createYouMarkerElement() {
  const wrapper = document.createElement('div');
  wrapper.className = 'gmap-you-marker';
  wrapper.title = 'You';
  wrapper.innerHTML = `
    <span class="gmap-you-pulse"></span>
    <span class="gmap-you-dot"></span>
    <span class="gmap-you-label">You</span>
  `;
  return wrapper;
}

function createCafePinElement(cafe, isSelected) {
  const pin = document.createElement('button');
  pin.type = 'button';
  pin.className = `gmap-cafe-pin ${isSelected ? 'is-selected' : ''} ${!cafe.isOpen ? 'is-closed' : ''}`;
  pin.setAttribute('aria-label', `${cafe.name}, rated ${cafe.rating}`);
  pin.innerHTML = `
    <span class="pin-dot">☕</span>
    <span class="pin-label">${cafe.name}</span>
  `;
  return pin;
}

function mapReviews(rawReviews = []) {
  return rawReviews.slice(0, 5).map((rev) => ({
    authorName: rev.authorAttribution?.displayName ?? 'Google User',
    rating: rev.rating ?? 5,
    relativeTime: rev.relativePublishTimeDescription ?? '',
    text: rev.text ?? '',
  }));
}

/**
 * Initializes Google Maps inside `container` and returns a controller for markers, Places, and Directions.
 */
export async function createGoogleMapController(
  container,
  { center, theme = 'light', onCenterMoved }
) {
  const libs = await loadGoogleMaps();
  const {
    Map,
    AdvancedMarkerElement,
    Place,
    Autocomplete,
    DirectionsService,
    DirectionsRenderer,
  } = libs;

  let currentTheme = theme;
  let currentZoom = 15;
  let lastSearchAnchor = null;
  let lastCafes = [];
  let lastSelectedCafe = null;
  let lastOnSelectCafe = null;

  const createMapInstance = (mapCenter, mapZoom, mapTheme) =>
    new Map(container, {
      center: { lat: mapCenter.lat, lng: mapCenter.lng },
      zoom: mapZoom,
      mapId: 'DEMO_MAP_ID',
      colorScheme: mapTheme === 'dark' ? 'DARK' : 'LIGHT',
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      clickableIcons: false,
    });

  let map = createMapInstance(center, currentZoom, currentTheme);

  const directionsService = DirectionsService ? new DirectionsService() : null;
  let directionsRenderer = DirectionsRenderer
    ? new DirectionsRenderer({
        map,
        suppressMarkers: true,
        polylineOptions: {
          strokeColor: currentTheme === 'dark' ? '#6ee7b7' : '#2d5a3d',
          strokeWeight: 5,
          strokeOpacity: 0.9,
        },
      })
    : null;

  let youMarker = new AdvancedMarkerElement({
    map,
    position: { lat: center.lat, lng: center.lng },
    content: createYouMarkerElement(),
    title: 'You',
    zIndex: 999,
  });

  let searchAnchorMarker = null;
  let meetMiddleMarkers = [];
  let cafeMarkers = [];
  let markerClusterer = new MarkerClusterer({ map, markers: [] });

  const attachMapListeners = (targetMap) => {
    if (onCenterMoved) {
      targetMap.addListener('dragend', () => {
        const c = targetMap.getCenter();
        if (c) onCenterMoved({ lat: c.lat(), lng: c.lng() });
      });
    }
    targetMap.addListener('zoom_changed', () => {
      currentZoom = targetMap.getZoom() ?? 15;
    });
  };

  attachMapListeners(map);

  const rebuildMarkersOnMap = () => {
    markerClusterer.clearMarkers();
    cafeMarkers = lastCafes
      .filter((cafe) => Boolean(cafe.coordinates))
      .map((cafe) => {
        const isSelected = lastSelectedCafe?.id === cafe.id;
        const content = createCafePinElement(cafe, isSelected);
        if (lastOnSelectCafe) {
          content.addEventListener('click', () => lastOnSelectCafe(cafe));
        }
        return new AdvancedMarkerElement({
          position: { lat: cafe.coordinates.lat, lng: cafe.coordinates.lng },
          content,
          title: cafe.name,
          zIndex: isSelected ? 200 : 100,
        });
      });
    markerClusterer.addMarkers(cafeMarkers);
  };

  return {
    setUserLocation(coords, { pan = true } = {}) {
      const pos = { lat: coords.lat, lng: coords.lng };
      if (pan) {
        map.panTo(pos);
        map.setZoom(15);
      }
      if (youMarker) {
        youMarker.position = pos;
      } else {
        youMarker = new AdvancedMarkerElement({
          map,
          position: pos,
          content: createYouMarkerElement(),
          title: 'You',
          zIndex: 999,
        });
      }
    },

    setMapCenter(coords, zoom = 15) {
      const pos = { lat: coords.lat, lng: coords.lng };
      map.panTo(pos);
      map.setZoom(zoom);
    },

    setSearchAnchor(coords, label = 'Searched Area') {
      const pos = { lat: coords.lat, lng: coords.lng };
      lastSearchAnchor = { coords: pos, label };
      if (searchAnchorMarker) {
        searchAnchorMarker.map = null;
      }
      const el = document.createElement('div');
      el.className = 'gmap-search-anchor';
      el.innerHTML = `<span class="anchor-pin">📌</span><span class="anchor-label">${label}</span>`;

      searchAnchorMarker = new AdvancedMarkerElement({
        map,
        position: pos,
        content: el,
        title: `Searched area: ${label}`,
        zIndex: 500,
      });
    },

    clearSearchAnchor() {
      lastSearchAnchor = null;
      if (searchAnchorMarker) {
        searchAnchorMarker.map = null;
        searchAnchorMarker = null;
      }
    },

    setMeetMiddleMarkers(locA, locB, midpoint) {
      meetMiddleMarkers.forEach((m) => {
        m.map = null;
      });
      meetMiddleMarkers = [];

      const makePin = (cls, text) => {
        const el = document.createElement('div');
        el.className = `gmap-middle-pin ${cls}`;
        el.textContent = text;
        return el;
      };

      if (locA) {
        meetMiddleMarkers.push(
          new AdvancedMarkerElement({
            map,
            position: { lat: locA.lat, lng: locA.lng },
            content: makePin('is-start-a', `A · ${locA.label || 'Start 1'}`),
            title: locA.label || 'Location A',
            zIndex: 600,
          })
        );
      }

      if (locB) {
        meetMiddleMarkers.push(
          new AdvancedMarkerElement({
            map,
            position: { lat: locB.lat, lng: locB.lng },
            content: makePin('is-start-b', `B · ${locB.label || 'Start 2'}`),
            title: locB.label || 'Location B',
            zIndex: 600,
          })
        );
      }

      if (midpoint) {
        meetMiddleMarkers.push(
          new AdvancedMarkerElement({
            map,
            position: { lat: midpoint.lat, lng: midpoint.lng },
            content: makePin('is-midpoint', '🎯 Midpoint'),
            title: 'Geographic Midpoint',
            zIndex: 700,
          })
        );
        map.panTo({ lat: midpoint.lat, lng: midpoint.lng });
        map.setZoom(14);
      }
    },

    clearMeetMiddleMarkers() {
      meetMiddleMarkers.forEach((m) => {
        m.map = null;
      });
      meetMiddleMarkers = [];
    },

    setTheme(nextTheme) {
      if (nextTheme === currentTheme) return;
      currentTheme = nextTheme;

      const c = map.getCenter();
      const mapCenter = c ? { lat: c.lat(), lng: c.lng() } : center;
      const youPos = youMarker?.position ?? mapCenter;

      markerClusterer.clearMarkers();
      if (youMarker) youMarker.map = null;
      if (searchAnchorMarker) searchAnchorMarker.map = null;

      map = createMapInstance(mapCenter, currentZoom, currentTheme);
      attachMapListeners(map);

      youMarker = new AdvancedMarkerElement({
        map,
        position: youPos,
        content: createYouMarkerElement(),
        title: 'You',
        zIndex: 999,
      });

      if (lastSearchAnchor) {
        const el = document.createElement('div');
        el.className = 'gmap-search-anchor';
        el.innerHTML = `<span class="anchor-pin">📌</span><span class="anchor-label">${lastSearchAnchor.label}</span>`;
        searchAnchorMarker = new AdvancedMarkerElement({
          map,
          position: lastSearchAnchor.coords,
          content: el,
          title: `Searched area: ${lastSearchAnchor.label}`,
          zIndex: 500,
        });
      }

      if (directionsRenderer) {
        directionsRenderer.setMap(map);
        directionsRenderer.setOptions({
          polylineOptions: {
            strokeColor: currentTheme === 'dark' ? '#6ee7b7' : '#2d5a3d',
            strokeWeight: 5,
            strokeOpacity: 0.9,
          },
        });
      }

      markerClusterer = new MarkerClusterer({ map, markers: [] });
      rebuildMarkersOnMap();
    },

    recenterOnUser(coords) {
      const pos = { lat: coords.lat, lng: coords.lng };
      map.panTo(pos);
      map.setZoom(15);
    },

    getCenter() {
      const c = map.getCenter();
      return c ? { lat: c.lat(), lng: c.lng() } : { lat: center.lat, lng: center.lng };
    },

    panToCafe(cafe) {
      if (cafe?.coordinates) {
        map.panTo({ lat: cafe.coordinates.lat, lng: cafe.coordinates.lng });
      }
    },

    attachPlacesAutocomplete(inputElement, onPlaceSelected) {
      if (!Autocomplete || !inputElement) return null;

      const autocomplete = new Autocomplete(inputElement, {
        fields: ['geometry', 'name', 'formatted_address'],
      });
      autocomplete.bindTo('bounds', map);

      autocomplete.addListener('place_changed', () => {
        const place = autocomplete.getPlace();
        const loc = place?.geometry?.location;
        if (!loc) return;

        const nextCenter = { lat: loc.lat(), lng: loc.lng() };
        map.panTo(nextCenter);
        map.setZoom(14);
        onPlaceSelected({
          ...nextCenter,
          label: place.name || place.formatted_address || 'Selected Area',
        });
      });

      return autocomplete;
    },

    syncCafeMarkers(cafes, selectedCafe, onSelectCafe) {
      lastCafes = cafes;
      lastSelectedCafe = selectedCafe;
      lastOnSelectCafe = onSelectCafe;
      rebuildMarkersOnMap();
    },

    async searchCafesInArea(areaCenter, radiusMeters = 2000, userLocation = areaCenter) {
      if (!Place?.searchNearby) {
        return {
          cafes: null,
          error: {
            type: 'network',
            message: 'Google Places API (New) is unavailable.',
          },
        };
      }

      try {
        const { places } = await Place.searchNearby({
          fields: [
            'id',
            'displayName',
            'location',
            'formattedAddress',
            'rating',
            'userRatingCount',
            'priceLevel',
            'regularOpeningHours',
            'photos',
            'reviews',
          ],
          locationRestriction: {
            center: { lat: areaCenter.lat, lng: areaCenter.lng },
            radius: radiusMeters,
          },
          includedPrimaryTypes: ['cafe'],
          rankPreference: 'DISTANCE',
          maxResultCount: 20,
        });

        if (!places?.length) {
          return { cafes: [], error: null };
        }

        const mapped = places.map((p) => {
          const coordinates = {
            lat: p.location?.lat() ?? areaCenter.lat,
            lng: p.location?.lng() ?? areaCenter.lng,
          };
          const distanceMeters = calculateDistanceMeters(userLocation, coordinates);
          const photoUrl = p.photos?.[0]?.getURI?.({ maxWidth: 320 }) ?? null;
          const photos = p.photos?.slice(0, 6).map((ph) => ph.getURI({ maxWidth: 800 })) ?? [];
          const reviews = mapReviews(p.reviews ?? []);
          const vibeTags = scanVibeTags(reviews, p.displayName ?? '');

          let isOpen = true;
          try {
            if (typeof p.isOpen === 'function') {
              const openResult = p.isOpen();
              if (typeof openResult === 'boolean') isOpen = openResult;
            }
          } catch {
            isOpen = true;
          }

          return {
            id: p.id,
            name: p.displayName ?? 'Cafe',
            neighborhood: p.formattedAddress?.split(',')[1]?.trim() || 'Nearby',
            address: p.formattedAddress ?? 'Address unavailable',
            rating: typeof p.rating === 'number' ? p.rating : 0,
            reviewCount: p.userRatingCount ?? 0,
            priceLevel: formatPriceLevelInr(p.priceLevel),
            isOpen,
            hours: p.regularOpeningHours?.weekdayDescriptions?.[0] ?? 'Hours unavailable',
            opening_hours: p.regularOpeningHours?.weekdayDescriptions ?? [],
            vibeTags,
            amenities: [],
            coordinates,
            photoUrl,
            photos,
            reviews,
            distanceMeters,
            distance: formatDistance(distanceMeters),
            eta: {
              walking: `${Math.max(2, Math.round(distanceMeters / 80))} min`,
              driving: `${Math.max(2, Math.round(distanceMeters / 450))} min`,
              transit: `${Math.max(3, Math.round(distanceMeters / 250))} min`,
            },
          };
        });

        return { cafes: mapped, error: null };
      } catch (err) {
        const msg = String(err?.message ?? err ?? '');
        const isQuota =
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('429') ||
          msg.toLowerCase().includes('quota');

        return {
          cafes: null,
          error: {
            type: isQuota ? 'quota' : 'network',
            message: isQuota
              ? 'Google Places API quota exceeded. Please try again later.'
              : `Could not fetch nearby cafes from Google Places: ${msg}`,
          },
        };
      }
    },

    async fetchPlaceDetails(placeId, userLocation = null) {
      if (!Place || !placeId) return null;

      try {
        const place = new Place({ id: placeId });
        await place.fetchFields({
          fields: [
            'id',
            'displayName',
            'location',
            'rating',
            'userRatingCount',
            'priceLevel',
            'formattedAddress',
            'nationalPhoneNumber',
            'internationalPhoneNumber',
            'websiteURI',
            'regularOpeningHours',
            'photos',
            'reviews',
          ],
        });

        const coordinates = place.location
          ? { lat: place.location.lat(), lng: place.location.lng() }
          : null;
        const distanceMeters =
          userLocation && coordinates
            ? calculateDistanceMeters(userLocation, coordinates)
            : null;
        const photos =
          place.photos?.slice(0, 6).map((photo) => photo.getURI({ maxWidth: 800 })) ?? [];
        const reviews = mapReviews(place.reviews ?? []);
        let isOpen = true;
        try {
          if (typeof place.isOpen === 'function') {
            const openRes = place.isOpen();
            if (typeof openRes === 'boolean') isOpen = openRes;
          }
        } catch {
          isOpen = true;
        }

        return {
          id: place.id ?? placeId,
          name: place.displayName ?? 'Cafe',
          neighborhood: place.formattedAddress?.split(',')[1]?.trim() || 'Nearby',
          rating: typeof place.rating === 'number' ? place.rating : 0,
          reviewCount: place.userRatingCount ?? 0,
          priceLevel: formatPriceLevelInr(place.priceLevel),
          isOpen,
          coordinates,
          distanceMeters,
          distance: formatDistance(distanceMeters),
          photoUrl: photos[0] ?? null,
          vibeTags: scanVibeTags(reviews, place.displayName ?? ''),
          formatted_address: place.formattedAddress ?? null,
          formatted_phone_number:
            place.nationalPhoneNumber ?? place.internationalPhoneNumber ?? null,
          website: place.websiteURI ?? null,
          opening_hours: place.regularOpeningHours?.weekdayDescriptions ?? [],
          photos,
          reviews,
        };
      } catch {
        return null;
      }
    },

    async drawDirections(origin, destination, travelMode = 'walking') {
      if (!directionsService || !directionsRenderer || !origin || !destination) {
        return null;
      }

      const modeMap = {
        walking: window.google.maps.TravelMode.WALKING,
        driving: window.google.maps.TravelMode.DRIVING,
        transit: window.google.maps.TravelMode.TRANSIT,
      };

      try {
        directionsRenderer.setMap(map);
        const result = await directionsService.route({
          origin: { lat: origin.lat, lng: origin.lng },
          destination: { lat: destination.lat, lng: destination.lng },
          travelMode: modeMap[travelMode] ?? window.google.maps.TravelMode.WALKING,
        });

        directionsRenderer.setDirections(result);
        const leg = result.routes?.[0]?.legs?.[0];
        return {
          durationText: leg?.duration?.text ?? null,
          distanceText: leg?.distance?.text ?? null,
          status: 'ok',
        };
      } catch {
        directionsRenderer.setDirections({ routes: [] });
        return {
          durationText: null,
          distanceText: null,
          status: 'no_route',
        };
      }
    },

    async drawOptimizedCrawlRoute(origin, crawlCafes = [], travelMode = 'walking') {
      if (!directionsService || !directionsRenderer || crawlCafes.length < 2) {
        return null;
      }

      const modeMap = {
        walking: window.google.maps.TravelMode.WALKING,
        driving: window.google.maps.TravelMode.DRIVING,
        transit: window.google.maps.TravelMode.TRANSIT,
      };

      const start = origin
        ? { lat: origin.lat, lng: origin.lng }
        : { lat: crawlCafes[0].coordinates.lat, lng: crawlCafes[0].coordinates.lng };
      const stops = origin ? crawlCafes : crawlCafes.slice(1);
      const destinationStop = stops[stops.length - 1];
      const waypoints = stops.slice(0, -1).map((c) => ({
        location: { lat: c.coordinates.lat, lng: c.coordinates.lng },
        stopover: true,
      }));

      try {
        directionsRenderer.setMap(map);
        const result = await directionsService.route({
          origin: start,
          destination: {
            lat: destinationStop.coordinates.lat,
            lng: destinationStop.coordinates.lng,
          },
          waypoints,
          optimizeWaypoints: true,
          travelMode: modeMap[travelMode] ?? window.google.maps.TravelMode.WALKING,
        });

        directionsRenderer.setDirections(result);
        const route = result.routes?.[0];
        const legs = route?.legs ?? [];
        const totalMeters = legs.reduce((sum, l) => sum + (l.distance?.value ?? 0), 0);
        const totalSeconds = legs.reduce((sum, l) => sum + (l.duration?.value ?? 0), 0);

        const totalMinutes = Math.max(1, Math.round(totalSeconds / 60));
        const durationText =
          totalMinutes >= 60
            ? `${Math.floor(totalMinutes / 60)} hr ${totalMinutes % 60} min`
            : `${totalMinutes} min`;

        return {
          durationText,
          distanceText: formatDistance(totalMeters),
          waypointOrder: route?.waypoint_order ?? [],
          status: 'ok',
        };
      } catch {
        directionsRenderer.setDirections({ routes: [] });
        return {
          durationText: null,
          distanceText: null,
          status: 'no_route',
        };
      }
    },

    clearDirections() {
      if (directionsRenderer) {
        directionsRenderer.setDirections({ routes: [] });
      }
    },
  };
}
