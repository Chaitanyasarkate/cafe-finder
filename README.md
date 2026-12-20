# ☕ Roast & Route — Cafe Finder

A modern, responsive **Cafe Finder** web application built with **Vite**, **Vanilla JavaScript (ES6+)**, **Google Maps & Places API**, and **Gemini AI**.

Find nearby cafes in real time, filter for work-friendly spots, summarize reviews with AI, plan multi-stop coffee crawls, and save your favorite places for offline viewing.

---


## ✨ Features

- **Real-Time GPS & Live Tracking**: Uses high-accuracy browser geolocation (`getCurrentPosition` + optional `watchPosition` **Live Track** mode) to show your position and live distances to nearby cafes.
- **Google Maps & Places Search**:
  - Fetches nearby cafes with live ratings, open/closed status, photos, and reviews.
  - **Places Autocomplete** to search any city, neighborhood, or address.
  - **Marker Clustering** (`@googlemaps/markerclusterer`) for clean map views.
- **Smart Filters & Work-From-Cafe Mode**:
  - Filter by **Open Now**, **Minimum Rating** (`All`, `3.5+`, `4.0+`, `4.5+`), and **Radius** (`1 km`, `2 km`, `5 km`).
  - Automatically scans reviews for work-friendly tags (`Good Wi-Fi`, `Laptop Friendly`, `Quiet Spot`, `Outdoor Seating`, `Parking Available`) and formats prices in INR (`₹`–`₹₹₹₹`).
- **Gemini AI Concierge** *(optional, requires `VITE_GEMINI_API_KEY`)*:
  - **AI Review Summary**: Crisp 2-bullet summary (*What People Love* & *Heads Up*) cached per cafe.
  - **AI Natural Language Search**: Search using plain English (e.g., *"quiet cafe with outdoor seating open now"*).
- **Social & Group Planning**:
  - **Meet in the Middle**: Enter two starting locations to find cafes near the geographic midpoint.
  - **Coffee Crawl**: Add up to 4 cafes and generate an optimized multi-stop route.
  - **Share & Deep-Link**: Copy a shareable `?cafeId=...` link or send directly to **WhatsApp**.
- **Saved Cafes & Personal Coffee Log**:
  - Bookmark favorites and mark cafes as **Visited** with personal tasting notes (persisted in `localStorage`).
- **Dark Mode & PWA Offline Support**:
  - Light/Dark coffee-house theme toggle, photo carousel with full-screen lightbox, and service worker caching (`manifest.json` + `sw.js`).

---

## 🚀 Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env` and add your API keys:
```env
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key
VITE_GEMINI_API_KEY=your_gemini_api_key_optional
```
> Make sure **Maps JavaScript API**, **Places API (New)**, and **Directions API** are enabled on your Google Cloud key.

### 3. Run locally
```bash
npm run dev
```
Open `http://localhost:5173` in your browser and allow **Location Access** when prompted.

### 4. Build for production
```bash
npm run build
```

---

## 📁 Project Structure

```text
cafe-finder/
├── index.html                  # Split-screen layout, modals, and PWA manifest link
├── package.json                # Dependencies (vite, @googlemaps/markerclusterer)
├── .env.example                # Environment variable template
├── public/
│   ├── icon.svg                # App icon
│   ├── manifest.json           # PWA manifest
│   └── sw.js                   # Offline app-shell service worker
└── src/
    ├── main.js                 # App entry point, event wiring, and state orchestration
    ├── mapService.js           # Google Maps, Places, Clustering, Geolocation & Directions
    ├── styles.css              # Light/dark coffee-house theme and responsive styles
    ├── state/
    │   └── store.js            # Reactive store and localStorage persistence
    ├── components/
    │   ├── CafeList.js         # Cafe cards, vibe badges, and empty/error states
    │   ├── CafeDetail.js       # Slide-over details, carousel, reviews, AI summary & log
    │   └── CrawlTray.js        # Multi-stop Coffee Crawl route planner
    ├── services/
    │   └── geminiService.js    # Gemini 2.5 Flash review summarizer & AI search parser
    └── utils/
        └── vibeScanner.js      # Review keyword scanner & INR price formatter
```
