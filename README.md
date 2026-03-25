# HealthLens — BYO-AI Personal Health Intelligence

Upload medical records from any source. Analyze them with your own AI. Track trends over time.

**Privacy-first:** All data stored in your browser. No server sees your health data. AI calls go directly from your browser to the provider you choose.

## Features

- **Upload anything** — PDFs, images/screenshots (OCR built in), FHIR, CCD/CDA, Apple Health XML, CSV, HL7, text
- **BYO-AI analysis** — Claude, GPT, Gemini, or OpenRouter (200+ models with one key)
- **Auto lab extraction** — 35+ tests extracted from PDFs with trend charts and reference ranges
- **Medications & health info** — prescriptions, supplements, allergies, conditions, family history
- **Health goals** — set targets, log progress, track with charts
- **Wearable import** — Apple Health, Oura, WHOOP, Garmin, Fitbit
- **Cross-device sync** — Google login + Supabase cloud sync (optional)
- **Zero-knowledge** — AES-256-GCM encrypted API keys, all data browser-local by default

## Deploy

1. Upload code to GitHub
2. Cloudflare Pages → Connect to Git → Build: `npm run build` → Output: `dist` → Env: `NODE_VERSION=20`
3. Done

## Optional Cloud Sync

Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables to enable Google login and cross-device sync.
