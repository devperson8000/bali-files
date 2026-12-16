# Bali Family Files 

The source code for the Bali family photo and video sharing website.

## Project structure

- index.html — page structure and family entry screen
- styles.css — responsive tropical styling and media viewer layout
- app.js and app-extra.js — family access, albums, uploads, downloads, presence, and Mitch-only admin panel
- favicon.svg — site icon
- tests/viewer.test.js — regression checks for the media viewer and backend connection

## Backend

The website continues to use the existing Supabase Edge Function at bali-fileshare. Media metadata and access checks remain server-side; media files continue to use the configured Google Drive storage integration.

Only the Supabase publishable key is present in the browser code. Do not add service-role keys, OAuth client secrets, family passcodes, or the separate admin passcode to this repository.

## Local checks

This is a static site and has no build step. Run npm test.

Vercel can serve the repository root directly.
