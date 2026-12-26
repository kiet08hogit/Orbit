# Orbit Mobile

The React Native companion to the Orbit campus marketplace web app (`/frontend`).
Same design language (solid black landing, Cursor black-and-white tokens, JetBrains Mono for the meetup code),
same backend (NestJS at `:3000`), same Supabase Auth, same Socket.IO chat.

## Stack

- **Expo SDK 58** + **Expo Router** (file-based routing)
- **TypeScript** strict
- **Supabase Auth** for sign-in, **Stripe React Native** for protected payments
- **expo-notifications** for iOS push registration, badge count, and tap routing
- **Reanimated** for swipe gestures
- **Inter** (open-source CursorGothic substitute) + **JetBrains Mono** via `@expo-google-fonts`
- **Instrument Serif Italic** for landing category panel titles
- **Lucide React Native** for icons (no emoji as icons)
- **Axios** + **Socket.IO** sharing the same backend as the web client

## Run

```bash
cd mobile
npm install --legacy-peer-deps
cp .env.example .env   # set EXPO_PUBLIC_SUPABASE_URL, EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY, EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY, and EXPO_PUBLIC_API_URL

# Make sure the backend + Redis stack is up — see the root /run-orbit skill.
npm run ios            # or: npm run android, npm run web
```

If `EXPO_PUBLIC_SUPABASE_URL` or `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is missing, the app shows a configuration screen instead of the sign-in form.

## TestFlight

Protected checkout needs a signed iOS build. From `mobile/`:

```bash
npx eas-cli build --platform ios --profile production
npx eas-cli submit --platform ios --profile production --latest
```

The production profile points the app at the public HTTPS API.

## Project layout

```
mobile/
├─ app/                 # expo-router file-based routes
│  ├─ _layout.tsx       # root: fonts, Supabase Auth, status bar, socket bridge, push registration and tap routing, Welcome to Orbit after sign-in
│  ├─ index.tsx         # landing — dark catalog, preview, meetup, FAQ
│  ├─ sign-in.tsx       # Supabase email/password sign-in
│  ├─ (tabs)/           # bottom tab nav (Home · Community · Match · Chat · You)
│  │  ├─ home.tsx       # signed-in home
│  │  ├─ community.tsx  # community feed
│  │  ├─ swipe.tsx      # tinder-style discovery deck (gesture + spring)
│  │  ├─ chat.tsx       # conversations inbox
│  │  └─ profile.tsx    # current user — stats, payouts, listings, settings
│  ├─ listings/index.tsx # Filters, All products, Sell now, and search
│  ├─ listings/[id]/index.tsx # detail — gallery, specs, trust, sticky CTA bar
│  ├─ wishlist.tsx      # saved listings
│  ├─ add-product.tsx   # new listing flow with image picker
│  ├─ chat/[conversationId].tsx  # thread with Socket.IO live updates
│  ├─ profile/[id].tsx  # public profile + their listings
│  ├─ checkout/[id].tsx # Stripe payment sheet entry
│  ├─ about.tsx
│  ├─ faqs.tsx
│  └─ privacy.tsx       # in-app privacy policy
├─ components/
│  ├─ ui/               # Button, Input, Card, Pill, Avatar, Divider, Screen, AppHeader, EmptyState
│  ├─ ListingCard.tsx
│  ├─ TabBar.tsx
│  ├─ LandingScenes.tsx # landing product preview and meetup handoff
│  ├─ HeroBeams.tsx     # landing hero light
│  ├─ CategoryPanels.tsx
│  ├─ TradeCards.tsx
│  ├─ HandoffScene.tsx  # canvas meetup handoff
│  ├─ OrbitHero.tsx     # 3 concentric orbital rings
│  ├─ Meteors.tsx       # ambient background motion
│  └─ ShinyText.tsx     # subtle headline shimmer
├─ theme/               # colors, typography, spacing — single source of truth
├─ lib/                 # api (axios + Supabase Bearer), socket, auth, types, format, push, notification-link
├─ hooks/               # useSavedListings, useUnreadChats, useWarmUpBrowser
├─ data/                # campus buildings for the meetup map
├─ assets/fonts/        # Instrument Serif Italic
└─ assets/images/       # orbit logo, hero, and landing photos
```

## Design tokens

Defined in `theme/colors.ts`. Dark surfaces, primary, and ring follow `frontend/app/globals.css` `.dark`.

- **Background:** `#000000` (dark default — single theme)
- **Foreground:** `#f7f7f4` (warm cream)
- **Ink:** `#26251e` (warm near-black, used for second-tile contrast band)
- **Primary / accent:** `#f7f7f4` with `#14120b` labels — primary CTAs and active states
- **Category tones:** peach / mint / blue / lavender / gold pastels remain in the palette
- **Type:** Inter for headings at Medium with tight tracking, matching the landing page;
  JetBrains Mono for the meetup code;
  Instrument Serif Italic for landing category panel titles
- **Depth:** hairline-only — no drop shadows, surfaces separated by `#262626` / `#3a3833` 1px borders
- **Radii:** 8 (buttons / inputs), 12 (cards), pill (chips & accent-y CTAs)

## Backend integration

Set `EXPO_PUBLIC_API_URL` to your NestJS host. The axios client (`lib/api.ts`) attaches a Supabase
Bearer token via the `registerTokenGetter` bridge in `app/_layout.tsx`. The Socket.IO client
(`lib/socket.ts`) connects with the same token in its `auth` payload, emits `authenticate`
on connect, and marks the socket ready once connected, because the live API often never
returns the authenticate ack.
After sign-in, `lib/push.ts` asks for notification permission, registers an `ExponentPushToken[...]` with `POST /notifications/push-token`, and syncs the app badge from unread inbox count.
Sign-out unregisters that token with `DELETE /notifications/push-token`.
A closed-app tap uses the push `linkUrl` to open the matching screen, or `/notifications` when `linkUrl` is missing.
The chat thread listens for `receive_message` and `message_images_uploaded` after the socket is ready.

Endpoints used:

| Endpoint | Where |
|---|---|
| `GET /listings/all` | Browse + wishlist + profile |
| `GET /listings/recommendations?q=` | Search |
| `GET /listings/:id` | Detail + checkout |
| `POST /listings` (multipart) | Add product |
| `GET /users/:id` | Public profile |
| `GET /conversations` | Chat inbox |
| `GET /conversations/:id/messages` | Thread |
| `GET /payments/connect/status` | Stripe Connect status (profile) |
| `POST /payments/connect` | Stripe Connect onboarding. The iOS app sends `{ "client": "ios" }` so Stripe returns through `/stripe/connect/return` and `orbit://stripe-connect`. |
| `POST /payments/intent` | Create or reuse a PaymentIntent for Payment Sheet checkout. Returns `stripeAccountId` for the account that owns the intent, or null when the intent lives on the platform |
| `GET /notifications` · `/unread-count` | Inbox and badge |
| `POST` · `DELETE /notifications/push-token` | Register or remove the Expo push token |

Protected checkout uses Stripe Payment Sheet and needs a development or TestFlight build. Expo Go cannot host the native Stripe module. The iOS beta accepts `pk_test_` publishable keys only.
