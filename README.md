# PULSE — Phase 1: Real-Time Messaging Foundation

PULSE is a dark, responsive, real-time messaging platform built with **React**, **TypeScript**, **Tailwind CSS**, **Firebase Authentication**, and **Cloud Firestore**, engineered to run strictly within the **Firebase Spark (zero-cost) plan**.

## Zero-Cost Spark Plan Architecture
- **No Firebase Cloud Storage**: Avatars use deterministic SVG presets and color tokens stored as small strings (`violet`, `cyan`, `obsidian`, `emerald`, `amber`, `rose`).
- **No Cloud Functions**: Conversation creation, atomic username reservation, message previews, group membership changes, and read watermarks run via Firestore `writeBatch()` and Zero-Trust Security Rules.
- **Bounded Real-Time Queries**: Message listeners use ordered limits, and user conversation lists read from `/users/{userId}/conversations` to prevent expensive `get()` fan-outs on list queries.
- **PII Isolation**: Public directory profiles (`/users/{userId}`) contain zero email addresses; email addresses are isolated in `/users/{userId}/private/info` readable only by the owning user.

## Setup Instructions

### 1. Firebase Authentication Providers
By default, AI Studio provisions **Google Sign-In**. Because PULSE supports **Email & Password authentication**, verify that the Email/Password provider is enabled in your Firebase project:
1. Open the [Firebase Console](https://console.firebase.google.com/) and select your project (`gen-lang-client-0762867340`).
2. Navigate to **Authentication** → **Sign-in method**.
3. Click **Add new provider** (or select **Email/Password**), toggle **Enable**, and click **Save**.
4. Make sure your app domain is listed under **Authentication** → **Settings** → **Authorized domains**.

### 2. Firestore Database & Security Rules
- The client configuration is loaded from `/firebase-applet-config.json`.
- Security rules live in `/firestore.rules` (validated with `@firebase/eslint-plugin-security-rules`) and enforce `request.auth.token.email_verified == true` for all reads and writes.
- Review and customize `/firestore.rules` before sharing broadly.

### 3. Environment Variables
No secret keys are required in client code. See `/.env.example` for optional runtime variables (`GEMINI_API_KEY` for future Phase 2 AI integrations, `APP_URL`).

### 4. Local Development & Firebase Hosting
```bash
npm install
npm run dev      # Starts Vite dev server on port 3000
npm run build    # Builds production bundle to dist/
npx eslint firestore.rules
```
To deploy to Firebase Hosting (free Spark tier):
```bash
npm run build
firebase deploy --only hosting,firestore:rules
```
