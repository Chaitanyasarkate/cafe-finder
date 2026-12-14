const AMENITY_LABELS = {
  wifi: 'Wi-Fi',
  outdoor: 'Outdoor',
  quiet: 'Quiet',
  roastery: 'Roastery',
};

function renderSkeletons(count = 4) {
  return Array.from({ length: count })
    .map(
      () => `
      <div class="cafe-card skeleton-card" aria-hidden="true">
        <div class="skeleton-row">
          <div class="skeleton-thumb"></div>
          <div class="skeleton-meta">
            <div class="skeleton-line skeleton-title"></div>
            <div class="skeleton-line skeleton-sub"></div>
            <div class="skeleton-chips">
              <span class="skeleton-pill"></span>
              <span class="skeleton-pill"></span>
            </div>
          </div>
        </div>
      </div>
    `
    )
    .join('');
}

function renderHeartSvg(isSaved) {
  return `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="${
      isSaved ? 'currentColor' : 'none'
    }" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
    </svg>
  `;
}

export function scrollToCafeCard(container, cafeId) {
  if (!container || !cafeId) return;
  const card = container.querySelector(`.cafe-card[data-cafe-id="${CSS.escape(cafeId)}"]`);
  if (card) {
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
}

export function renderCafeList(
  container,
  {
    cafes,
    savedCafeIds,
    crawlCafeIds,
    visitedCafeIds,
    vibeChecks,
    selectedCafe,
    travelMode,
    isLoading,
    locationStatus,
    locationMessage,
    activeTab,
    hasFilters,
    apiError,
    onSelect,
    onToggleSave,
    onToggleCrawl,
    onResetFilters,
    onRetryLocation,
    onRetry,
  }
) {
  if (locationStatus === 'blocked' && activeTab === 'nearby') {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">📍</span>
        <h3>Location Access Blocked</h3>
        <p>${locationMessage || 'Please allow Location Access in your browser settings to discover nearby cafes.'}</p>
        <button type="button" class="empty-reset-btn" id="list-retry-location-btn">Retry Location</button>
      </div>
    `;
    container.querySelector('#list-retry-location-btn')?.addEventListener('click', onRetryLocation);
    return;
  }

  if (isLoading) {
    container.innerHTML = renderSkeletons(4);
    return;
  }

  const errorBannerHtml = apiError
    ? `
      <div class="error-state-card" role="alert">
        <div>
          <strong>${apiError.type === 'quota' ? 'API Quota Exceeded' : 'Connection Issue'}</strong>
          <p>${apiError.message}</p>
        </div>
        <button type="button" class="retry-btn" id="api-retry-btn">Retry</button>
      </div>
    `
    : '';

  if (cafes.length === 0) {
    const emptyTitle =
      activeTab === 'saved'
        ? 'No saved cafes yet'
        : activeTab === 'log'
          ? 'Your Coffee Log is empty'
          : 'No matching cafes found';
    const emptyBody =
      activeTab === 'saved'
        ? 'Tap the heart icon on any cafe card or detail panel to bookmark it here.'
        : activeTab === 'log'
          ? 'Mark any cafe as Visited in its detail view to log tasting notes and visits.'
          : 'Try expanding the search radius, clearing filters, or searching another area.';

    const resetBtnHtml =
      activeTab === 'nearby' && hasFilters
        ? `<button type="button" class="empty-reset-btn" id="empty-reset-filters-btn">Reset Filters</button>`
        : '';

    container.innerHTML = `
      ${errorBannerHtml}
      <div class="empty-state">
        <span class="empty-icon" aria-hidden="true">${
          activeTab === 'saved' ? '♡' : activeTab === 'log' ? '📓' : '🫘'
        }</span>
        <h3>${emptyTitle}</h3>
        <p>${emptyBody}</p>
        ${resetBtnHtml}
      </div>
    `;
    container.querySelector('#api-retry-btn')?.addEventListener('click', onRetry);
    container.querySelector('#empty-reset-filters-btn')?.addEventListener('click', onResetFilters);
    return;
  }

  const cardsHtml = cafes
    .map((cafe) => {
      const isSelected = selectedCafe?.id === cafe.id;
      const isSaved = savedCafeIds?.has(cafe.id);
      const isInCrawl = crawlCafeIds?.has(cafe.id);
      const isVisited = visitedCafeIds?.has(cafe.id);
      const eta = cafe.eta?.[travelMode] ?? cafe.eta?.walking ?? '';
      const statusClass = cafe.isOpen ? 'status-open' : 'status-closed';
      const statusText = cafe.isOpen ? 'Open' : 'Closed';
      const reviewCount = typeof cafe.reviewCount === 'number' ? cafe.reviewCount : 0;
      const customVibe = vibeChecks?.[cafe.id] ?? null;
      const vibeBadges = (cafe.vibeTags ?? []).slice(0, 2);

      const thumbHtml = cafe.photoUrl
        ? `<img
            class="cafe-thumb"
            src="${cafe.photoUrl}"
            alt="${cafe.name}"
            loading="lazy"
            onerror="this.replaceWith(Object.assign(document.createElement('div'), { className: 'cafe-thumb-placeholder', textContent: '☕' }))"
          />`
        : `<div class="cafe-thumb-placeholder" aria-hidden="true">☕</div>`;

      return `
        <article
          class="cafe-card ${isSelected ? 'is-selected' : ''}"
          role="listitem"
          tabindex="0"
          data-cafe-id="${cafe.id}"
          aria-selected="${isSelected}"
        >
          <div class="cafe-card-layout">
            ${thumbHtml}
            <div class="cafe-card-content">
              <div class="cafe-card-top">
                <div class="cafe-title-wrap">
                  <h2 class="cafe-name">${cafe.name}</h2>
                  <p class="cafe-neighborhood">${cafe.neighborhood}${cafe.priceLevel ? ` · ${cafe.priceLevel}` : ''}</p>
                </div>
                <div class="card-top-actions">
                  <span class="rating-badge" aria-label="Rated ${cafe.rating} from ${reviewCount} reviews">
                    ★ ${cafe.rating > 0 ? cafe.rating.toFixed(1) : 'New'} <span class="review-count">(${reviewCount})</span>
                  </span>
                  <button
                    type="button"
                    class="save-heart-btn ${isSaved ? 'is-saved' : ''}"
                    data-save-id="${cafe.id}"
                    aria-label="${isSaved ? 'Remove from saved cafes' : 'Save cafe'}"
                    aria-pressed="${isSaved}"
                    title="${isSaved ? 'Saved' : 'Save cafe'}"
                  >
                    ${renderHeartSvg(isSaved)}
                  </button>
                </div>
              </div>

              <div class="cafe-card-bottom">
                <div class="cafe-tags">
                  <span class="status-pill ${statusClass}">${statusText}</span>
                  ${isVisited ? `<span class="visited-badge">✓ Visited</span>` : ''}
                  ${customVibe ? `<span class="vibe-check-badge">${customVibe}</span>` : ''}
                  ${vibeBadges
                    .map((tag) => `<span class="vibe-tag">${tag}</span>`)
                    .join('')}
                  ${!vibeBadges.length
                    ? (cafe.amenities ?? [])
                        .slice(0, 2)
                        .map((key) => `<span class="mini-tag">${AMENITY_LABELS[key] ?? key}</span>`)
                        .join('')
                    : ''}
                </div>
                <div class="card-bottom-right">
                  <button
                    type="button"
                    class="crawl-mini-btn ${isInCrawl ? 'is-added' : ''}"
                    data-crawl-id="${cafe.id}"
                    title="${isInCrawl ? 'Remove from Coffee Crawl' : 'Add to Coffee Crawl (max 4)'}"
                  >
                    ${isInCrawl ? '✓ Crawl' : '+ Crawl'}
                  </button>
                  <span class="eta-badge">${cafe.distance}${eta && eta !== '—' ? ` · ${eta}` : ''}</span>
                </div>
              </div>
              ${
                activeTab === 'log' && cafe.logEntry
                  ? `<p class="log-note-preview">📝 ${cafe.logEntry.notes || 'Visited — no tasting note added yet.'}</p>`
                  : ''
              }
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  container.innerHTML = `${errorBannerHtml}${cardsHtml}`;

  container.querySelector('#api-retry-btn')?.addEventListener('click', onRetry);

  container.querySelectorAll('.save-heart-btn[data-save-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cafe = cafes.find((c) => c.id === btn.dataset.saveId);
      if (cafe) onToggleSave(cafe);
    });
  });

  container.querySelectorAll('.crawl-mini-btn[data-crawl-id]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const cafe = cafes.find((c) => c.id === btn.dataset.crawlId);
      if (cafe) onToggleCrawl?.(cafe);
    });
  });

  container.querySelectorAll('.cafe-card[data-cafe-id]').forEach((card) => {
    const select = () => {
      const cafe = cafes.find((c) => c.id === card.dataset.cafeId);
      if (cafe) onSelect(cafe);
    };
    card.addEventListener('click', select);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select();
      }
    });
  });
}
