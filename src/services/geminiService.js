/**
 * Gemini API Concierge service (`gemini-2.5-flash`) for:
 * 1. Summarizing cafe reviews into "What People Love" and "Heads Up" (cached per place_id).
 * 2. Parsing natural-language search queries into structured filter criteria.
 */

const SUMMARY_STORAGE_KEY = 'cafe_finder_ai_summaries_v1';
const memorySummaryCache = new Map();

function loadStoredSummaries() {
  try {
    const raw = window.localStorage.getItem(SUMMARY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveSummaryToStorage(placeId, summary) {
  try {
    const current = loadStoredSummaries();
    current[placeId] = summary;
    window.localStorage.setItem(SUMMARY_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors
  }
}

function getApiKey() {
  return import.meta.env.VITE_GEMINI_API_KEY;
}

export function isGeminiConfigured() {
  const key = getApiKey();
  return Boolean(key && key !== 'your_gemini_api_key_here');
}

async function callGeminiJson(prompt) {
  const apiKey = getApiKey();
  if (!isGeminiConfigured()) {
    throw new Error('VITE_GEMINI_API_KEY is not configured.');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
    apiKey
  )}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    throw new Error(`Gemini API error (${res.status})`);
  }

  const data = await res.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
  return JSON.parse(rawText);
}

/**
 * Generates a 2-bullet AI summary ("What People Love" and "Heads Up") cached per placeId.
 */
export async function summarizeReviewsWithGemini(placeId, cafeName, reviews = []) {
  if (!placeId) return null;

  if (memorySummaryCache.has(placeId)) {
    return memorySummaryCache.get(placeId);
  }

  const stored = loadStoredSummaries();
  if (stored[placeId]) {
    memorySummaryCache.set(placeId, stored[placeId]);
    return stored[placeId];
  }

  if (!isGeminiConfigured() || !reviews.length) {
    return null;
  }

  const reviewText = reviews
    .slice(0, 5)
    .map((r, i) => `Review ${i + 1} (${r.rating}★): ${r.text}`)
    .join('\n');

  const prompt = `Summarize these customer reviews for the cafe "${cafeName}" into crisp, concise JSON with exactly two string fields:
- "whatPeopleLove": one short sentence highlighting the top praised aspects.
- "headsUp": one short sentence noting any common caveats, wait times, noise, or pricing (or "No major drawbacks mentioned." if none).

Reviews:
${reviewText}`;

  const parsed = await callGeminiJson(prompt);
  const summary = {
    whatPeopleLove: parsed.whatPeopleLove || 'Great coffee and welcoming atmosphere.',
    headsUp: parsed.headsUp || 'No major drawbacks mentioned.',
  };

  memorySummaryCache.set(placeId, summary);
  saveSummaryToStorage(placeId, summary);
  return summary;
}

/**
 * Parses a natural-language cafe query into structured filter criteria.
 */
export async function parseNaturalLanguageSearch(query) {
  if (!isGeminiConfigured() || !query?.trim()) {
    return null;
  }

  const prompt = `Convert this user cafe search query into structured JSON filter criteria.
Query: "${query.trim()}"

Return JSON with these optional fields:
- "minRating": number (0, 3.5, 4, or 4.5)
- "openNow": boolean
- "workFromCafe": boolean (true if user mentions work, laptop, study, wifi, quiet, outlets)
- "vibeKeywords": array of short lowercase strings to match in cafe name/tags/reviews (e.g. ["outdoor", "quiet", "wifi"])
- "radius": number in meters (1000, 2000, or 5000)`;

  const parsed = await callGeminiJson(prompt);
  return {
    minRating: typeof parsed.minRating === 'number' ? parsed.minRating : 0,
    openNow: Boolean(parsed.openNow),
    workFromCafe: Boolean(parsed.workFromCafe),
    vibeKeywords: Array.isArray(parsed.vibeKeywords) ? parsed.vibeKeywords : [],
    radius: [1000, 2000, 5000].includes(Number(parsed.radius)) ? Number(parsed.radius) : null,
  };
}
