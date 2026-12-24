# Spec: Web Frontend

## Purpose

The web frontend is a single-page application (SPA) built with Vite, React, and TypeScript. It provides the user interface for browsing challenges, submitting solutions, and viewing results. During development it proxies API requests to the local Go API server.

## Requirements

### Requirement: Vite dev server starts and serves the SPA
The frontend SHALL be a Vite + React + TypeScript project. Running `npm run dev` SHALL start a dev server on port 5173 (default) and serve the application.

#### Scenario: Dev server starts
- **WHEN** `npm run dev` is run in `web/`
- **THEN** the Vite dev server starts and prints a local URL

#### Scenario: TypeScript strict mode enabled
- **WHEN** the project is compiled
- **THEN** `strict: true` is set in `tsconfig.json` and the build succeeds with no type errors

### Requirement: API calls proxied to the backend in development
The Vite dev config SHALL proxy requests with the `/api/` prefix to `http://localhost:8080` so the frontend can call the API without CORS issues during development.

#### Scenario: Proxied API request
- **WHEN** the frontend fetches `/api/v1/healthz` in development
- **THEN** Vite forwards the request to `http://localhost:8080/api/v1/healthz`

### Requirement: Placeholder home page renders without errors
The SPA SHALL render a placeholder home page at `/` with the application name "Ascend" and no runtime errors in the browser console.

#### Scenario: Home page renders
- **WHEN** a user navigates to `/`
- **THEN** a page with the text "Ascend" is displayed and the browser console shows no errors

### Requirement: Production build succeeds
Running `npm run build` SHALL produce a static bundle in `web/dist/` with no TypeScript or build errors. The bundle SHALL include the Monaco Editor web workers bundled by Vite automatically via `@monaco-editor/react`.

#### Scenario: Build output exists
- **WHEN** `npm run build` completes successfully
- **THEN** `web/dist/index.html` exists and the exit code is 0

#### Scenario: Monaco workers are included in the build
- **WHEN** `npm run build` completes successfully
- **THEN** the `web/dist/` directory contains Monaco worker assets and no worker-related errors appear in the browser console

### Requirement: Challenge page displays notes below description
When a challenge has a non-null `notes` field, the challenge detail page SHALL render it below the description paragraph as a visually distinct instructional block (e.g., bordered aside or highlighted paragraph). When `notes` is null or empty, nothing is rendered in that position.

#### Scenario: Notes rendered when present
- **WHEN** a user navigates to `/challenges/:id` for a challenge whose `notes` field is non-null
- **THEN** the notes text is displayed below the description in a visually distinct block before the examples table

#### Scenario: Nothing rendered when notes is null
- **WHEN** a user navigates to `/challenges/:id` for a challenge whose `notes` field is null
- **THEN** no notes block is displayed on the page

### Requirement: Usable with one thumb
On a phone the main sections SHALL be in a bar at the bottom, except where the screen is for solving, modelling or
editing. What is touched SHALL be at least 44px tall in new pages, and fields SHALL use letters of 16px or more, so the
phone doesn't zoom by itself.

#### Scenario: Solving a challenge on a phone
- **WHEN** a student opens a challenge on a phone
- **THEN** they switch between the statement and the code without scrolling, the code uses the phone's own selection
  and keyboard, and a row of keys offers indentation, undo and the symbols of that language
