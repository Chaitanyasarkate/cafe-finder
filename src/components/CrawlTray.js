export function renderCrawlTray(
  container,
  { crawlCafes, crawlRouteInfo, isCrawlLoading, travelMode, onRemoveStop, onClear, onOptimize }
) {
  if (!crawlCafes?.length) {
    container.classList.add('hidden');
    container.innerHTML = '';
    return;
  }

  container.classList.remove('hidden');

  const routeStatusHtml = isCrawlLoading
    ? `<div class="crawl-route-meta">Optimizing multi-stop route...</div>`
    : crawlRouteInfo?.status === 'ok'
      ? `<div class="crawl-route-meta is-ready">
          <strong>Optimized (${travelMode}):</strong> ${crawlRouteInfo.durationText} · ${crawlRouteInfo.distanceText}
        </div>`
      : crawlRouteInfo?.status === 'no_route'
        ? `<div class="crawl-route-meta is-error">No multi-stop route available for ${travelMode}.</div>`
        : '';

  container.innerHTML = `
    <div class="crawl-tray-header">
      <strong>☕ Coffee Crawl (${crawlCafes.length}/4)</strong>
      <button type="button" class="text-btn" id="crawl-clear-btn">Clear</button>
    </div>
    <div class="crawl-stops">
      ${crawlCafes
        .map(
          (c, i) => `
          <span class="crawl-stop-pill">
            <span>${i + 1}. ${c.name}</span>
            <button type="button" class="crawl-remove-btn" data-remove-crawl="${c.id}" aria-label="Remove ${c.name}">✕</button>
          </span>
        `
        )
        .join('')}
    </div>
    ${routeStatusHtml}
    <button
      type="button"
      class="primary-btn crawl-optimize-btn"
      id="optimize-crawl-btn"
      ${crawlCafes.length < 2 || isCrawlLoading ? 'disabled' : ''}
    >
      ${crawlCafes.length < 2 ? 'Add at least 2 cafes to optimize' : 'Optimize Crawl Route'}
    </button>
  `;

  container.querySelector('#crawl-clear-btn')?.addEventListener('click', onClear);
  container.querySelector('#optimize-crawl-btn')?.addEventListener('click', onOptimize);
  container.querySelectorAll('[data-remove-crawl]').forEach((btn) => {
    btn.addEventListener('click', () => onRemoveStop(btn.dataset.removeCrawl));
  });
}
