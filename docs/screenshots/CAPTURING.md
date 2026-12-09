# Capturing the README screenshots

The screenshots in this folder come from the **web** build of the app, at
iPhone 15 Pro Max size, so they can be retaken in a couple of minutes without a
device, a simulator or a real account.

## Recipe

1. Start the dev server from a worktree with the project's `.env`:

   ```bash
   npm ci
   npx expo start --web --port 8099
   ```

2. Stand in for the signed-in account. The app reads everything through
   `config/supabase.ts`, so a **local-only, never committed** replacement for
   that module is enough: it returns a fixed demo user from `auth.getSession()`
   and canned rows from `from(<table>)` for `profiles`, `user_settings`,
   `user_stats`, `prayer_schedule`, `prayer_sessions`, `prayers`,
   `prayer_collections` and `scripture_favorites`. Two more local-only edits make
   the web build behave like a phone:

   - `requestNotificationPermissions()` returns `false` on web — notification
     categories do not exist there and the error overlay covers the screen.
   - `getBlockedAppSelection()` and the store's initial `appSelection` return a
     selection, so Home and Settings show protection as it looks once Screen
     Time has been set up.

   Revert all of these with `git checkout --` before committing.

3. Screenshot each route with Playwright, at `viewport 430 × 932`,
   `deviceScaleFactor: 3`, `isMobile: true`, then downscale to 860px wide.
   The routes, in the order the files are numbered:

   | File | Route |
   | --- | --- |
   | `01-welcome` | `/welcome` |
   | `02-value` | `/value` |
   | `03-apps` | `/apps` |
   | `04-frequency` | `/frequency` |
   | `05-home` | `/` |
   | `06-prayers` | `/prayers` |
   | `07-journey` | `/journey` |
   | `08-settings` | `/settings` |
   | `09-intercept` | `/intercept` |
   | `10-active-prayer` | `/active-prayer` (wait ~45s so the timer has moved) |
   | `11-prayer-complete` | `/prayer-complete` |
   | `12-prayer-schedule` | `/prayer-schedule` |
   | `13-journal` | `/journal` |
   | `14-scripture` | `/scripture` |

   Wait for `document.fonts.ready` plus a few seconds before each shot, or the
   Ionicons glyphs and the entry animations are caught half-drawn.

## What a web capture cannot show

App blocking is native. The "Apps to pause" screen shows its platform notice,
and the row of paused app icons on Home — drawn by iOS from opaque Screen Time
tokens — is absent on web. Anything that has to show real blocking needs a
device screenshot instead.
