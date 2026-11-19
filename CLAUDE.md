# CLAUDE.md — Eqdeha Mobile App (Expo)

## What this is
Mobile app for **Eqdeha**, a local delivery app in Ezbet Sekina (Egypt). One app, two roles:
- **Customer**: orders from local shops or "anything", tracks the courier, chats, pays the courier directly.
- **Courier**: registers, waits for admin approval, accepts orders, makes shop invoices, delivers.
The admin dashboard is a separate web project — not here.

Backend: Spring Boot REST API (`/api/v1/**`). Base URL from `EXPO_PUBLIC_API_URL`.

## Design source of truth
`design/` contains every screen as an HTML file (390×844, RTL Arabic, inline styles). See `design/INDEX.md`.
- Rebuild each screen in React Native to match the HTML: layout, spacing, radii, colors, font sizes, texts.
- `{{...}}`, `<sc-for>`, `<sc-if>` and the script at the bottom are the screen's dynamic data and states — implement them with real state/API data.
- `<a href="X.dc.html">` = navigate to screen X.
- Never invent new colors or fonts. If a screen is missing (e.g. password fields), design it in the same style.

## Stack
- Expo (latest SDK) + **Expo Router** (file-based routes in `app/`), TypeScript strict.
- State: Zustand (auth/session). Server data: TanStack Query. HTTP: axios with one instance + interceptors.
- Forms: react-hook-form + zod.
- Token: `expo-secure-store` (never AsyncStorage).
- Fonts: `@expo-google-fonts/cairo` (400, 600, 700, 800).
- Maps: `react-native-maps` + `expo-location`. Camera/images: `expo-image-picker` / `expo-camera`.
- Icons: draw them as `react-native-svg` components matching the SVGs in the HTML.

## RTL
The whole app is Arabic RTL. Force RTL at startup (`I18nManager.allowRTL(true)` + `forceRTL(true)`, reload once if needed). Use `start/end` instead of `left/right`. Phone numbers, codes and wallet numbers stay LTR.

## Theme tokens (`src/theme/`)
| Token | Value | Use |
|---|---|---|
| primary | #0F4C5C | headers, main brand |
| primaryLight | #1A5E70 | chips/buttons on top of primary |
| primaryDark | #0A3540 | pressed/link hover |
| accent | #FFB703 | main action buttons (text on it: #3A2A00) |
| accentLight | #FFF1CC | highlights, points |
| background | #F7F5F0 | screen background |
| surface | #FFFFFF | cards |
| text | #1F2A30 | main text |
| textMuted | #5B6770 | secondary text |
| textOnPrimary | #FFFFFF / #CFE6EA | text on primary (main / secondary) |
| border | #D9D6CE | inputs |
| divider | #E6E2D8 / #EFECE4 | separators |
| success | #2A9D8F (bg #DDF1EE, text #1B6B61) | done states |
| danger | #E63946 (bg #FBE3E4, text #A32D2D / #C1121F) | errors, cancel |
Radii: inputs 14, cards 18, big cards 22, pills 999. Header bottom radius 28. Buttons height 52–56.

## Structure
```
app/                     # Expo Router routes only (thin)
  (auth)/                # splash, phone, terms, otp, profile, login, forgot
  (customer)/            # tabs: home, orders, account + stack screens
  (courier)/             # tabs: orders, wallet, account + stack screens
src/
  api/                   # axios instance, endpoints per feature
  components/ui/         # Button, TextField, PhoneField, OtpInput, Card, Header, Chip, Pill, ScreenContainer...
  features/<feature>/    # hooks, components, schemas per feature (auth, shops, orders...)
  store/                 # zustand stores
  theme/                 # colors, spacing, typography
  utils/                 # phone normalize (+201XXXXXXXXX), formatters (Arabic digits, EGP)
```
Rules: screens use shared `components/ui` (no copy-pasted styles); API calls only through `src/api`; show backend `message` (already Arabic) on errors.

## Backend connection
- `src/api/config.ts`: base URL = `EXPO_PUBLIC_API_URL` (`.env.local`), else in dev the Metro host IP on port 8080, else localhost / `10.0.2.2` (Android emulator).
- `src/api/client.ts`: the one axios instance. It adds `Authorization: Bearer <token>` from the session store and turns every failure into `ApiError { code, message, status, fieldErrors }` (`message` is Arabic from the backend; network errors get a local Arabic message). Show `errorMessage(e)`; put `fieldErrors[field]` under the matching input.
- `src/api/<feature>.ts`: typed endpoint functions mirroring the backend DTOs. Phones are sent as `+20` + the 10 digits the screens keep.
- Multipart: append files as `{ uri, name, type }` on native and as a Blob on web (see `appendImage` in `src/api/auth.ts`).
- Session: `src/store/session.ts` (zustand) — `signIn(authResponse)` stores the JWT in expo-secure-store (localStorage on web, dev only).
- Sign-up step data (phone, verificationToken) lives in `features/auth/signupDraft.ts`, never in route params.
- Terms: `src/api/terms.ts` + `features/auth/termsStore.ts`. The Terms screen shows the server text (`## ` lines = section titles) for `?role=customer|courier`; sign-up step 1 sends the loaded `termsVersion`. On `TERMS_NOT_ACCEPTED` the box is unticked and the new version reloaded. `user.termsUpToDate === false` after login → show the terms and call `acceptTerms(id)` (to build with login).
- Connected so far:
  - **Customer sign-up**: phone → `/customer/signup/send-otp`, OTP → `/verify-otp`, profile → `/complete` → signed in → `/home`.
  - **Courier sign-up**: phone → `/courier/signup/send-otp`, OTP → `/verify-otp`, info (23-CInfo) is only saved in the draft, vehicle (24-CVehicle) sends everything to `/courier/signup/complete` (multipart, 4 photos, 120 s timeout) → `/courier-pending?message=` (no token: the account waits for admin approval). Backend field errors for step-3 fields are put in `signupDraft.courierInfoErrors` and the vehicle screen goes back so the info screen shows and focuses them; step 4 is kept in `signupDraft.courierVehicle` so the photos survive that trip.
  - **Login** (customer and courier, one endpoint `POST /api/v1/auth/login`): the tab only changes the links; the response's `user.role` decides the home. Routing after login / app start is in `features/auth/afterLogin.ts` (`goAfterLogin`): `termsUpToDate === false` → `/terms?mode=update` (accept → `POST /api/v1/terms/accept` → home; back = sign out); courier `needs_fix` → `/courier-pending?mode=fix&message=<note>` (limited token; the resubmit screen isn't built yet); otherwise `/home` or `/courier-home`. Errors: `INVALID_CREDENTIALS` under the password; `COURIER_PENDING_APPROVAL` → `/courier-pending?mode=wait`; rejected / suspended / banned / network → popup.
  - **Saved session**: the splash hydrates the session and calls `GET /api/v1/auth/me` (8 s timeout). 401 → signed out → login; 403 (needs_fix token) or no internet → the saved profile is used. "تسجيل الخروج" on the placeholder homes signs out (local only, no backend logout endpoint yet).
  - **Home → "محلات عزبة سكينة"**: categories from `GET /api/v1/categories` (`src/api/catalog.ts`, store `src/store/categories.ts`, reloaded each time Home is focused; the last good list stays on screen if a refresh fails). Icon: `iconUrl` image (via `fileUrl()` in `src/api/config.ts`) → `iconKey` if it's one of `CATEGORY_ICON_KEYS` (`components/CategoryIcon.tsx`) → first letter. The icon fills the whole 56×56 tile with no background (image: `cover`, rounded 18; drawn icon / letter in the category `color`). Tapping opens `/shops?categoryId=<id>`.
  - **06-Shops**: `GET /api/v1/shops?categoryId=&q=&page=&size=20` through `features/shops/useShops.ts` (reload from page 0 on any filter change, search debounced 350 ms, older answers ignored, `loadMore` via `ScreenContainer onEndReached`). Category chips = `useCategories`: a chip lists that category's shops, "الكل" = no `categoryId` (every active category). The search box sends `q` = part of the shop name **or** street (no street chips — the design's street row was dropped on purpose). Card (`components/ShopCard.tsx`): `photoUrl` image, else first-letter tile in the category `color` on `tint(color)`; hours line + open pill from `opensAt/closesAt/isOpen/openNow` (`features/shops/shopText.ts`). Tapping adds a **snapshot** `{shopId, name, categoryName, street}` to `orderDraft` (07-ShopOrder renders from it, generic order-box hint). "اطلب تاني" in 20-Orders reloads each shop with `GET /api/v1/shops/{id}` (deleted ones skipped).
  - **Customer order flow** (`src/api/orders.ts`, helpers in `src/features/orders/`): every order screen takes `?id=<orderId>` (fallback: the last order opened, `useActiveOrder.orderId`). `useCustomerOrder(id)` re-reads `GET /orders/{id}` (+ `/invoices`) on every WebSocket event about the order, and over HTTP while focused (5 s when the socket is down, 30 s when it's up).
    - 09-MapPick writes `orderDraft.delivery` (lat/lng, street = `address`, building/floor/apartment/landmark) or `orderDraft.pickup`. The delivery address is kept after an order (no saved-addresses backend yet); there is no default address — the customer must pick one.
    - 07-ShopOrder: fee from `POST /orders/quote` (all shops + first shop only, for the "أول محل / محلات زيادة" split) → `POST /orders/shops` → `/tracking?id`. Max shops = `features/orders/limits.ts` (backend default 5, not exposed by the API).
    - 08-AnyOrder: `?scope=outside` (home "من أي مكان") / `inside` ("من داخل سكينة"). The pickup is **required** (backend rule) — the design's "سيبها للمندوب" choice was removed. Fee range from `GET /orders/anything/quote`, stepper ±5 inside min..max → `POST /orders/anything` → `/offers?id`.
    - 11-Offers: `GET /orders/{id}/offers` (on every event of the order, HTTP fallback 5 s / 30 s), accept / reject, "زوّد عرضك" = next 3 steps of 5 up to `maxFee` (`PATCH /fee`), cancel. Leaves for tracking once a courier has the order.
    - 12-Tracking: steps from `status`, newest-invoice banner, shops with their invoice state, courier wallet. Cancel only while `new…buying` with no invoice. NEW anything order → offers; delivered → 16 (or 15 when rated); cancelled / expired → notice. **No call button**: the API never gives the customer the courier's phone (privacy) — chat only.
    - 14-Invoice `?id&invoice` (photo + receipt via `fileUrl`, substitutes tagged "بديل"), 15-FinalInvoice (`GET /final-invoice` + items from `/invoices`; the cash/transfer choice there is only a reminder), 16-Delivered (`POST /orders/{id}/rating`, tags FAST / RESPECTFUL / ITEMS_OK / QUICK_REPLY).
    - 20-Orders: `GET /orders/my?size=100` + `?unrated=true` (for "قيّم المندوب"), split into الحالية / السابقة / الملغية on the client (`historyItem`).
  - **Points** (10-Points customer, 32-CPoints courier — one shared `components/PointsView.tsx`; `src/api/points.ts`, `store/points.ts`): `GET /api/v1/points` (balance, `redeemPoints` → `redeemValue`, earn rules from `pointsPerEgp` / `pointsPerRating` / `pointsPer5Star`, customer `vouchers`) + `/points/history` paged 20 by 20 (signed amounts, titles by reason). "استبدل" → confirm → `POST /points/redeem`:
    - customer: a voucher off the **delivery fee only** of the next order (reserved on it when placed; a remainder carries over). Shown as green cards ("عندك خصم X ج…" / "…محجوز على أوردر #"). 15-FinalInvoice shows "خصم النقاط (من التوصيل) −X" and `total` already has it off.
    - courier: credit on the debt at once → `useCourier.applyDebt` + points. **`debt` is a signed net position**: negative = credit (`features/courier/debt.ts` `debtView` → "رصيدك عند التطبيق +X ج" on 26-CHome; never cash). 29-CDeliver shows the customer's discount (the courier collects less, the app pays it back: "+X") and "حسابك مع التطبيق: من … لـ …" (`positionText`).
    - Home / Account points chips = `usePoints().summary.balance` (`loadSummary` on focus); cleared on sign-out. The design's dev-only balance toggle was removed (it only previewed sample numbers).
  - **Courier reviews** (19-CourierReviews, `src/api/reviews.ts`): customer `/courier-reviews?courier=<id>` → `GET /couriers/{id}/reviews/summary` + `/reviews?filter=all|positive|negative`; a signed-in courier opening the same route (from 31-CProfile) gets their own (`/courier/me/reviews…`). Header stats = rating, `deliveredOrders` (مشوار), `completionRate` (٪, "—" when null); stars bars from `starsDistribution`, tags with count > 0, list paged 20 by 20 on scroll, filter change reloads (older answers ignored). A review without a comment shows its tag labels. Empty states for a new courier. 31-CProfile's rating card uses `useCourier().me.ratingAvg/ratingCount` (the rest of that screen is still sample data).
  - **Notifications** (17-Notifications, home bell) — `src/api/notifications.ts`, `store/notifications.ts`, `features/notifications/notificationView.ts`: `RealtimeProvider` loads the inbox right after sign-in (bell count), adds every `/user/queue/notifications` push on top and takes its `unreadCount`, clears on sign-out. The screen reloads on focus, pages on scroll (20 per page), tap = mark read (optimistic) + open `notificationTarget` (by backend `type` + `linkId`, per role: customer → offers / delivered / tracking; courier → courier-chat / wallet / home), "اعتبرها كلها مقروءة" = `POST /read-all`. Icon per type: `notificationKind` → `NOTIFICATION_KINDS`. The dev-only lock-screen strip previews the two newest real ones. No phone push yet (device tokens + FCM not built).
  - **Chat** (13-Chat customer `?id=`, inside 27-CChat for the courier) — `src/api/chat.ts`, `src/features/chat/`:
    - `useOrderChat(orderId, myId)`: newest 30 from `GET /orders/{id}/messages` (+ "رسايل أقدم" → `?before=nextBefore`), live `/user/topic/orders/{id}/chat` (`MESSAGE` merged by id, `READ` → my ✓✓, `TYPING` → "بيكتب…" for 4 s), HTTP re-read of the newest page as fallback (5 s / 30 s). Sending is optimistic: a pending bubble ("…") → the server's message, or "متبعتتش · دوس عشان تبعت تاني" (retry); `CHAT_CLOSED` / 403 drop it with a popup; `CHAT_RATE_LIMIT` popup. Typing → `SEND /app/orders/{id}/typing` at most every 3 s. Seeing the screen marks the other side's newest message read (`POST /messages/read`).
    - System lines (status changes, invoices, problem reports) come from the server and show as grey pills. The courier sees the green "you're free now" banner at the pickup moment (local, from `pickedUpAt`).
    - `chatView.chatRows` maps messages → `<ChatBubble>` (time + ✓ / ✓✓ under mine; photos via `fileUrl`). 12-Tracking's chat badge = `useUnreadCount` (server count on focus, +1 per live message from the other side).
    - The customer has no call button (no courier phone in the API); the courier can call the customer.
  - **Courier order flow** (`src/api/courier.ts`, helpers in `src/features/courier/`; multipart helpers shared in `src/api/multipart.ts`):
    - `store/courier.ts`: `me` = `GET /courier/me` (name, photo, `online`, `debt`, `debtStatus`, `debtLimit`, points); `setOnline` = `PATCH /courier/availability`. Wallet history, payment proof and points redemption are still sample data (finance phase not built).
    - 26-CHome: reloads me + `GET /courier/orders/my?size=100` + the feed `GET /courier/orders/available` while focused (HTTP every 10 s when the socket is down, 60 s when it's up). Live: feed `ORDER_NEW` (card added on top) / `ORDER_UPDATED` (replaced, my offer kept) / `ORDER_REMOVED`; `OFFER_ACCEPTED` → popup + opens the order; `OFFER_REJECTED` → stepper back; anything else (status, `DEBT_LIMIT_REACHED`) → reload. Earnings = Σ (deliveryFee − commission) of my delivered orders today / last 7 days. `debtStatus != ok` → the suspended card, no feed. Holding an order before pickup → feed cards locked ("استلم أوردرك الأول"). Cards (`components/NearbyOrderCards.tsx`): one shop → simple card, several → route card, anything → price stepper ±5 inside min..max: equal to the customer's fee = accept, else `POST /offers`; a sent offer shows "اسحبه" (`DELETE /offers`).
    - 27-CChat `?id=`: the next step comes from `features/courier/courierFlow.ts` (`nextStep`: status + stops + invoices): accepted → start; shops: arrive at the next un-invoiced stop → invoice it → … → pickup + to-customer in one tap; anything: arrive at pickup → invoice → pickup; to_customer → 29. Give back (before pickup) asks for a reason chip. Re-reads the order on its WebSocket events (+ HTTP fallback): customer cancel / 404 → popup → home. The real order chat runs below the request card (see Chat).
    - 28-CInvoice `?id&stop`: camera photo + device time + precise GPS (`getMyLocation({ precise: true })`), items with a "بديل" toggle, optional receipt → `POST /invoices` (multipart `items[i].name/price/isSubstitute`). A stop already invoiced starts from its items (sending again replaces it). `INVOICE_PHOTO_STALE` / `INVOICE_TOO_FAR` → reshoot.
    - 29-CDeliver `?id`: `GET /final-invoice`, cash / transfer + "received" checkbox, then `POST /deliver` with my location → popup with commission, new debt, points → home.
  - **Realtime (STOMP over WebSocket)** — `src/realtime/`:
    - `stompClient.ts`: our own minimal STOMP 1.2 client (no dependency). Not `@stomp/stompjs`: it needs `TextDecoder` (React Native doesn't provide it) and RN's WebSocket mangles the frame-ending NULL. Frames go out as UTF-8 binary; each incoming message is one frame (trailing NULL optional). Heart-beats 10 s both ways, dead after 25 s silence, reconnect back-off 1→30 s with re-subscribe. A refused SUBSCRIBE (`FORBIDDEN: subscription to X`) drops that subscription; `SESSION_REPLACED` / `SESSION_ENDED` / `TOKEN_INVALID` or close code 4001 → stop for good.
    - `socket.ts`: the one `socket`, URL = `EXPO_PUBLIC_API_URL` with `ws` + `/ws`, `DEST` (destinations), `useSocketEvent(dest | null, handler)`, `useSocketStatus()`, `usePollInterval(fast, slow)` (HTTP fallback rate by socket state).
    - `RealtimeProvider.tsx` (mounted once in `app/_layout.tsx`): connects while a customer or an **approved** courier is signed in, `wake()` when the app returns to the foreground, `/user/queue/session` or a refused CONNECT → popup "اتقفلت الجلسة" → sign out → `/login`. Online courier (and socket connected) → `SEND /app/courier/location` every 15 s (foreground only — no background location).
    - Customer 12-Tracking subscribes `/topic/orders/{id}/location` while a courier works on it → "المندوب على بعد X منك" (straight line to the drop-off).
    - Tested end-to-end against the backend with Node (sign-up → connect → login elsewhere → `SESSION_REPLACED` + close; second socket alive through heart-beats).
  - Forgot-password is still UI-only. The `add_wallet` nextStep has no screen yet (goes to courier home).

## Phase 2 screens (UI only, not connected yet)
- Customer tabs `src/app/(customer)/(tabs)/` (home 05, orders 20, account 18) + stack screens 06–17, 19. Courier tabs `src/app/(courier)/(tabs)/` (courier-home 26, courier-wallet 30, courier-account 31) + 27, 28, 29, 32. Route files only re-export `src/features/<role>/screens/*`.
- Sample data: `src/mocks/*` (typed like API responses, `{ data }`). Replace with `src/api` calls when connecting; screens never hardcode data.
- Local state: zustand in `src/store/` — `orderDraft` (07/08/09 form), `activeOrder` (last opened order id), `customer` (profile + notifications), `points`, `courier` (26–32 flow, debt, wallet).
- `<DevSwitch>` / dev-only toggles (12, 26, 30, 10/32 header, 17 push preview, 27 "جرّب: اتبعتت") render only when `__DEV__`.
- Map: `components/map/MapCanvas.tsx` (react-native-maps) with a static `.web.tsx` fallback.

## Commands
```bash
npx expo start          # dev server (press a / i, or scan with Expo Go)
npx expo start -c       # clear cache
npx tsc --noEmit        # type check
```
