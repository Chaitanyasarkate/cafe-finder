import { VIBE_CHECK_OPTIONS } from '../utils/vibeScanner.js';

const TRAVEL_MODES = [
  { id: 'walking', label: 'Walking', icon: '🚶' },
  { id: 'driving', label: 'Driving', icon: '🚗' },
  { id: 'transit', label: 'Transit', icon: '🚇' },
];

function renderStars(rating = 5) {
  const rounded = Math.max(1, Math.min(5, Math.round(rating)));
  return '★'.repeat(rounded) + '☆'.repeat(5 - rounded);
}

export function renderCafeDetail(
  container,
  {
    cafe,
    isSaved,
    isVisited,
    isInCrawl,
    coffeeLogNote,
    selectedVibeCheck,
    details,
    isDetailsLoading,
    aiSummary,
    isAiSummaryLoading,
    aiEnabled,
    travelMode,
    routeInfo,
    isRouteLoading,
    onClose,
    onToggleSave,
    onToggleVisited,
    onSaveLogNote,
    onToggleCrawl,
    onSelectVibeCheck,
    onTravelModeChange,
    onOpenLightbox,
  }
) {
  if (!cafe) {
    container.classList.remove('is-open');
    container.setAttribute('aria-hidden', 'true');
    container.innerHTML = '';
    return;
  }

  const statusClass = cafe.isOpen ? 'status-open' : 'status-closed';
  const statusText = cafe.isOpen ? 'Open Now' : 'Currently Closed';
  const reviewCount = typeof cafe.reviewCount === 'number' ? cafe.reviewCount : 0;

  const address = details?.formatted_address ?? cafe.address;
  const phone = details?.formatted_phone_number ?? null;
  const website = details?.website ?? null;
  const openingHours = details?.opening_hours?.length
    ? details.opening_hours
    : cafe.opening_hours?.length
      ? cafe.opening_hours
      : [cafe.hours];
  const photos = (
    details?.photos?.length
      ? details.photos
      : cafe.photos?.length
        ? cafe.photos
        : cafe.photoUrl
          ? [cafe.photoUrl]
          : []
  ).slice(0, 6);

  const rawReviews = details?.reviews?.length ? details.reviews : cafe.reviews ?? [];
  const reviews = rawReviews.slice(0, 5);
  const vibeTags = cafe.vibeTags ?? [];

  const fallbackEta = cafe.eta?.[travelMode] ?? '—';
  const routeSummaryHtml = isRouteLoading
    ? `<div class="route-summary-card is-loading">Calculating ${travelMode} route...</div>`
    : routeInfo?.status === 'no_route'
      ? `<div class="route-summary-card is-unavailable" role="status">
          <div>
            <span class="route-label">Route Unavailable</span>
            <strong class="route-value">No ${travelMode} route available. Try another mode.</strong>
          </div>
        </div>`
      : routeInfo?.durationText && routeInfo?.distanceText
        ? `<div class="route-summary-card">
            <div>
              <span class="route-label">Estimated Route</span>
              <strong class="route-value">${routeInfo.durationText} · ${routeInfo.distanceText}</strong>
            </div>
            <span class="route-badge">${travelMode}</span>
          </div>`
        : `<div class="route-summary-card">
            <div>
              <span class="route-label">Estimated (${travelMode})</span>
              <strong class="route-value">${fallbackEta} · ${cafe.distance}</strong>
            </div>
            <span class="route-badge">Preview</span>
          </div>`;

  const carouselHtml = photos.length
    ? `<div class="photo-carousel" data-carousel>
        <div class="carousel-track" id="detail-carousel-track">
          ${photos
            .map(
              (src, idx) =>
                `<img
                  class="carousel-slide"
                  src="${src}"
                  alt="${cafe.name} photo ${idx + 1}"
                  data-photo-index="${idx}"
                  loading="lazy"
                />`
            )
            .join('')}
        </div>
        ${
          photos.length > 1
            ? `<button type="button" class="carousel-btn carousel-prev" id="carousel-prev" aria-label="Previous photo">‹</button>
               <button type="button" class="carousel-btn carousel-next" id="carousel-next" aria-label="Next photo">›</button>`
            : ''
        }
        <span class="carousel-hint">Click photo to expand (${photos.length})</span>
      </div>`
    : '';

  const aiSummaryHtml = aiEnabled
    ? `<div class="drawer-section">
        <div class="ai-summary-card">
          <div class="ai-card-header">
            <span class="ai-badge">✨ Gemini AI Summary</span>
          </div>
          ${
            isAiSummaryLoading
              ? `<p class="ai-loading">Summarizing customer reviews...</p>`
              : aiSummary
                ? `<ul class="ai-bullets">
                    <li><strong>What People Love:</strong> ${aiSummary.whatPeopleLove}</li>
                    <li><strong>Heads Up:</strong> ${aiSummary.headsUp}</li>
                  </ul>`
                : `<p class="ai-loading">Not enough review text to summarize.</p>`
          }
        </div>
      </div>`
    : '';

  const reviewsHtml = isDetailsLoading && !reviews.length
    ? `<div class="detail-skeleton">Loading reviews...</div>`
    : reviews.length
      ? `<div class="reviews-list">
          ${reviews
            .map(
              (rev) => `
              <article class="review-card">
                <div class="review-header">
                  <strong class="review-author">${rev.authorName}</strong>
                  <span class="review-time">${rev.relativeTime}</span>
                </div>
                <div class="review-stars" aria-label="${rev.rating} out of 5 stars">
                  ${renderStars(rev.rating)}
                </div>
                <p class="review-text">${rev.text || 'No written review provided.'}</p>
              </article>
            `
            )
            .join('')}
        </div>`
      : `<p class="empty-reviews">No user reviews available for this cafe yet.</p>`;

  container.classList.add('is-open');
  container.setAttribute('aria-hidden', 'false');

  container.innerHTML = `
    <div class="drawer-header">
      <button type="button" class="drawer-back-btn" id="drawer-close-btn">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <line x1="19" y1="12" x2="5" y2="12"></line>
          <polyline points="12 19 5 12 12 5"></polyline>
        </svg>
        Back to Results
      </button>
      <div class="drawer-header-right">
        <button
          type="button"
          class="save-heart-btn ${isSaved ? 'is-saved' : ''}"
          id="drawer-save-btn"
          aria-label="${isSaved ? 'Remove from saved cafes' : 'Save cafe'}"
          aria-pressed="${Boolean(isSaved)}"
          title="${isSaved ? 'Saved' : 'Save cafe'}"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="${
            isSaved ? 'currentColor' : 'none'
          }" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
          </svg>
        </button>
        <span class="status-pill ${statusClass}">${statusText}</span>
      </div>
    </div>

    <div class="drawer-body">
      <div class="drawer-hero">
        <div class="drawer-title-row">
          <h2 class="drawer-title">${cafe.name}</h2>
          <span class="rating-badge">★ ${cafe.rating > 0 ? cafe.rating.toFixed(1) : 'New'} (${reviewCount})</span>
        </div>
        <p class="drawer-subtitle">
          ${cafe.neighborhood}${cafe.priceLevel ? ` · ${cafe.priceLevel}` : ''} · ${cafe.distance}
        </p>
        ${
          vibeTags.length
            ? `<div class="drawer-vibe-tags">
                ${vibeTags.map((t) => `<span class="vibe-tag">${t}</span>`).join('')}
              </div>`
            : ''
        }
      </div>

      ${carouselHtml}

      <!-- Social Share & Crawl Actions -->
      <div class="drawer-action-bar">
        <button type="button" class="action-pill-btn" id="share-link-btn">
          🔗 Share Link
        </button>
        <a
          class="action-pill-btn whatsapp-btn"
          id="share-whatsapp-btn"
          href="https://wa.me/?text=${encodeURIComponent(
            `☕ Let's check out ${cafe.name} (${cafe.rating > 0 ? `${cafe.rating.toFixed(1)}★` : 'New'})\n📍 ${address}\n🗺️ https://www.google.com/maps/search/?api=1&query=${cafe.coordinates?.lat ?? ''},${cafe.coordinates?.lng ?? ''}&query_place_id=${encodeURIComponent(cafe.id)}`
          )}"
          target="_blank"
          rel="noopener noreferrer"
        >
          💬 WhatsApp
        </a>
        <button
          type="button"
          class="action-pill-btn ${isInCrawl ? 'is-active' : ''}"
          id="drawer-crawl-btn"
        >
          ${isInCrawl ? '✓ In Crawl' : '+ Coffee Crawl'}
        </button>
      </div>

      <!-- Personal Coffee Log & Visited Tracker -->
      <div class="drawer-section">
        <div class="log-section-header">
          <h3 class="section-label">Personal Coffee Log</h3>
          <button
            type="button"
            class="visited-toggle-btn ${isVisited ? 'is-visited' : ''}"
            id="drawer-visited-btn"
            aria-pressed="${Boolean(isVisited)}"
          >
            ${isVisited ? '✓ Visited' : 'Mark as Visited'}
          </button>
        </div>
        <div class="coffee-log-box">
          <textarea
            id="coffee-log-textarea"
            class="coffee-log-textarea"
            rows="2"
            placeholder="Write tasting notes (e.g., Great Vietnamese iced coffee, sit near the window)..."
          >${coffeeLogNote ?? ''}</textarea>
          <div class="coffee-log-actions">
            <button type="button" class="banner-action-btn" id="save-log-note-btn">Save Note</button>
          </div>
        </div>
      </div>

      <div class="drawer-section">
        <h3 class="section-label">Vibe Check (Saved Locally)</h3>
        <div class="vibe-check-selector" role="group" aria-label="Vibe check tag">
          ${VIBE_CHECK_OPTIONS.map((vibe) => {
            const active = selectedVibeCheck === vibe;
            return `
              <button
                type="button"
                class="vibe-option-btn ${active ? 'is-active' : ''}"
                data-vibe-option="${vibe}"
                aria-pressed="${active}"
              >
                ${vibe}
              </button>
            `;
          }).join('')}
        </div>
      </div>

      ${aiSummaryHtml}

      <div class="drawer-section">
        <h3 class="section-label">Get Directions</h3>
        <div class="travel-mode-group" role="group" aria-label="Travel mode">
          ${TRAVEL_MODES.map((mode) => {
            const active = mode.id === travelMode;
            return `
              <button
                type="button"
                class="travel-mode-btn ${active ? 'is-active' : ''}"
                data-travel-mode="${mode.id}"
                aria-pressed="${active}"
              >
                <span class="mode-icon" aria-hidden="true">${mode.icon}</span>
                <span class="mode-name">${mode.label}</span>
              </button>
            `;
          }).join('')}
        </div>
        ${routeSummaryHtml}
      </div>

      <div class="drawer-section">
        <h3 class="section-label">Place Details</h3>
        <dl class="detail-list">
          <div class="detail-row">
            <dt>Address</dt>
            <dd>${address}</dd>
          </div>
          ${
            phone
              ? `<div class="detail-row">
                  <dt>Phone</dt>
                  <dd><a class="detail-link" href="tel:${phone}">${phone}</a></dd>
                </div>`
              : ''
          }
          ${
            website
              ? `<div class="detail-row">
                  <dt>Website</dt>
                  <dd><a class="detail-link" href="${website}" target="_blank" rel="noopener noreferrer">Visit website ↗</a></dd>
                </div>`
              : ''
          }
          <div class="detail-row detail-row-hours">
            <dt>Hours</dt>
            <dd>
              <ul class="hours-list">
                ${openingHours.map((line) => `<li>${line}</li>`).join('')}
              </ul>
            </dd>
          </div>
        </dl>
      </div>

      <div class="drawer-section">
        <h3 class="section-label">Top User Reviews</h3>
        ${reviewsHtml}
      </div>
    </div>
  `;

  container.querySelector('#drawer-close-btn')?.addEventListener('click', onClose);
  container.querySelector('#drawer-save-btn')?.addEventListener('click', () => onToggleSave(cafe));
  container.querySelector('#drawer-crawl-btn')?.addEventListener('click', () => onToggleCrawl?.(cafe));
  container.querySelector('#drawer-visited-btn')?.addEventListener('click', () => onToggleVisited?.(cafe));

  const noteInput = container.querySelector('#coffee-log-textarea');
  const saveNoteBtn = container.querySelector('#save-log-note-btn');
  saveNoteBtn?.addEventListener('click', () => {
    onSaveLogNote?.(cafe, noteInput?.value ?? '');
    saveNoteBtn.textContent = 'Saved ✓';
    setTimeout(() => {
      saveNoteBtn.textContent = 'Save Note';
    }, 1200);
  });

  const shareBtn = container.querySelector('#share-link-btn');
  shareBtn?.addEventListener('click', async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('cafeId', cafe.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      shareBtn.textContent = '✓ Link Copied!';
    } catch {
      window.history.replaceState({}, '', url.toString());
      shareBtn.textContent = '✓ URL Updated';
    }
    setTimeout(() => {
      shareBtn.textContent = '🔗 Share Link';
    }, 1500);
  });

  container.querySelectorAll('[data-vibe-option]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onSelectVibeCheck(cafe.id, btn.dataset.vibeOption);
    });
  });

  container.querySelectorAll('[data-travel-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      onTravelModeChange(btn.dataset.travelMode);
    });
  });

  // Carousel scroll & lightbox click
  const track = container.querySelector('#detail-carousel-track');
  if (track) {
    container.querySelector('#carousel-prev')?.addEventListener('click', () => {
      track.scrollBy({ left: -track.clientWidth * 0.85, behavior: 'smooth' });
    });
    container.querySelector('#carousel-next')?.addEventListener('click', () => {
      track.scrollBy({ left: track.clientWidth * 0.85, behavior: 'smooth' });
    });
    track.querySelectorAll('.carousel-slide').forEach((img) => {
      img.addEventListener('click', () => {
        onOpenLightbox?.(photos, Number(img.dataset.photoIndex) || 0);
      });
    });
  }
}
