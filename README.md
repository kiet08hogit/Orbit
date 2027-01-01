# <img width="50" height="50" alt="Orbit_logo" src="https://github.com/user-attachments/assets/cdc7c95f-4867-45cf-9288-f3d07af498f9" /> Orbit

**Orbit** is a verified marketplace and community platform exclusively for university students. Marketplace and community accounts require a verified `.edu` email address.

Try Orbit on the web at [shopwithorbit.vercel.app](https://shopwithorbit.vercel.app). The [architecture notes and diagrams](Architecture/) cover the original design, and the sections below describe the current implementation.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [System Architecture](#system-architecture)
- [Repository Layout](#repository-layout)
- [Backend Module Map](#backend-module-map)
- [Request Lifecycle](#request-lifecycle)
- [Data Model](#data-model)
- [How It Works](#how-it-works)
  - [Authentication and .edu Gating](#authentication-and-edu-gating)
  - [Creating a Listing](#creating-a-listing)
  - [Search and Discovery](#search-and-discovery)
  - [Real-Time Chat](#real-time-chat)
  - [Notifications and iOS push](#notifications-and-ios-push)
  - [Secure Meetup Verification](#secure-meetup-verification)
  - [Protected Payments](#protected-payments)
- [How Redis Is Used](#how-redis-is-used)
- [API Reference](#api-reference)
- [Getting Started](#getting-started)
- [Load Testing](#load-testing)
- [CI/CD](#cicd)

---

## Features

| Feature | What it does |
|---|---|
| **Verified access** | Supabase Auth, with `.edu` enforcement in sign-up, the signed-in layout, and the auth guard |
| **Marketplace listings** | Eight categories, multi-image uploads to S3, offers, and price negotiation |
| **AI listing assistant** | Upload a photo and Gemini drafts the title, description, price, and category |
| **Semantic search** | Natural-language queries matched against pgvector embeddings |
| **Swipe discovery** | Tinder-style like/skip feed that feeds a recommendation vector |
| **Community hub** | Posts, likes, comments, follows, and an in-app notification inbox |
| **Real-time chat** | Socket.io messaging with read receipts, image messages, and replies |
| **iOS push** | Expo push for inbox rows, including chat, offers, and meetups, with tap-through to the matching screen |
| **AI meetup detection** | Gemini reads chat for a proposed time and place, then offers to schedule it |
| **Secure meetups** | Six-digit codes verified in person to confirm handoff |
| **Protected payments** | Stripe Connect Express authorizes card payments at checkout and captures them after the meetup. The seller payout reflects an estimated processing fee |
| **Moderation** | AWS Rekognition screens image uploads. Reports, warnings, bans, and an admin dashboard support community moderation |

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Web** | Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn/ui, Framer Motion |
| **Mobile** | Expo SDK 58, Expo Router, React Native |
| **Backend** | NestJS 11, TypeScript, Socket.io |
| **Database** | PostgreSQL with the `pgvector` extension, via Prisma 7 (Amazon RDS) |
| **Cache / Queue** | Amazon ElastiCache (Redis) for response cache, rate-limit store, BullMQ broker, and Expo push tokens |
| **Auth** | Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js`) |
| **Payments** | Stripe Connect Express destination charges with manual capture |
| **AI** | Gemini Embedding 2 for search and recommendations, Gemini 3.5 Flash-Lite for photo drafting and meetup detection |
| **Storage** | Amazon S3 with presigned URLs |
| **Image moderation** | AWS Rekognition |
| **Maps** | Mapbox GL |

---

## System Architecture

```mermaid
graph TB
    subgraph clients["Clients"]
        Web["Next.js 16 Web App<br/>App Router · React 19"]
        Mobile["Expo Mobile App<br/>React Native"]
    end

    subgraph api["NestJS Backend · port 3000"]
        Pipeline["Guards and Interceptors<br/>throttle · auth · cache · presign"]
        REST["REST Controllers"]
        WS["Socket.io Gateway"]
        Workers["BullMQ Workers"]
    end

    Edge["AWS ECS Express service ingress"]

    subgraph data["Data Layer"]
        PG[("PostgreSQL + pgvector")]
        Redis[("Amazon ElastiCache<br/>Redis · TLS")]
        S3[("Amazon S3")]
    end

    subgraph external["External Services"]
        Auth["Supabase Auth"]
        Stripe["Stripe Connect"]
        Gemini["Google Gemini"]
        Moderation["AWS Rekognition"]
    end

    Web <-->|"HTTPS · Socket.io"| Edge
    Mobile <-->|"HTTPS · Socket.io"| Edge
    Edge --> Pipeline
    Edge <--> WS

    Pipeline --> REST
    REST --> PG
    REST --> S3
    REST --> Redis
    WS --> PG
    Workers --> Redis

    REST -.->|"verify JWT"| Auth
    REST -.->|"payment intents"| Stripe
    REST -.->|"embed · vision"| Gemini
    WS -.->|"meetup detection"| Gemini
    REST -.->|"moderate uploads"| Moderation
    Auth -.->|"user webhooks"| REST
    Stripe -.->|"payment webhooks"| REST
```

---

## Repository Layout

The source checkout has the following structure. The documentation snapshot contains this README and the architecture folder.

```
Orbit source checkout/
├── backend/            NestJS API, Prisma schema, WebSocket gateway
│   ├── prisma/         schema.prisma — models, enums, pgvector column
│   └── src/
│       ├── common/     guards, interceptors, decorators, shared types
│       ├── database/   PrismaService and module
│       └── modules/    one folder per domain (see module map)
├── frontend/           Next.js 16 web client
│   └── app/            App Router pages
├── mobile/             Expo + React Native client
├── load-tests/         k6 scripts
├── Architecture/       design notes and diagrams (Obsidian vault)
├── infra/              Redis and regional WAF infrastructure template
└── docker-compose.yml  local pgvector Postgres
```

---

## Backend Module Map

Each domain is a self-contained Nest module with its own controller and service.

```mermaid
graph LR
    subgraph core["Identity and Access"]
        Users["UsersModule<br/>profiles · follows · .edu codes"]
        Webhooks["WebhooksModule<br/>Supabase Auth sync"]
        Admin["AdminModule<br/>stats · bans · reports"]
    end

    subgraph market["Marketplace"]
        Listings["ListingsModule<br/>CRUD · feed · swipe · vectors"]
        Offers["OffersModule<br/>price negotiation"]
        Transactions["TransactionsModule<br/>reservations · meetups"]
        Payments["PaymentsModule<br/>Stripe Connect Express"]
    end

    subgraph social["Community"]
        Posts["PostsModule<br/>posts · likes · comments"]
        Chat["ChatModule<br/>gateway · conversations"]
        Reviews["ReviewsModule<br/>seller ratings"]
        Notifications["NotificationsModule"]
        Reports["ReportsModule"]
    end

    subgraph infra["Infrastructure"]
        Storage["StorageModule<br/>S3 upload · presign"]
        AI["AiModule<br/>Gemini embed · vision"]
        Jobs["JobsModule<br/>BullMQ processors"]
        Health["HealthModule"]
    end

    Listings --> AI
    Listings --> Storage
    Listings --> Chat
    Offers --> Listings
    Transactions --> Chat
    Payments --> Transactions
    Chat --> AI
    Chat --> Storage
    Posts --> Storage
    Webhooks --> Users
```

---

## Request Lifecycle

Every HTTP request passes through the same pipeline before it reaches a controller:

```mermaid
flowchart TD
    Req["Incoming request"] --> Throttle{"ThrottlerGuard<br/>global · ElastiCache-backed"}
    Throttle -->|"over 100 req/min per IP"| R429["429 Too Many Requests"]
    Throttle -->|"within limit"| Auth{"Route has ClerkAuthGuard?"}

    Auth -->|"no · public route"| Cache
    Auth -->|"yes"| Verify["Verify Supabase JWT<br/>require .edu"]
    Verify -->|"invalid"| R401["401 Unauthorized"]
    Verify -->|"non-.edu email"| R403["403 Forbidden"]
    Verify -->|"banned"| R403
    Verify -->|"ok"| Attach["Attach req.user<br/>clerkUserId + email + isEduVerified"]

    Attach --> Cache{"CacheInterceptor<br/>on this route?"}
    Cache -->|"hit"| Presign
    Cache -->|"miss"| Validate["ValidationPipe<br/>whitelist · transform"]
    Validate --> Handler["Controller and Service<br/>Prisma queries"]
    Handler --> Store["Store response in ElastiCache<br/>TTL 60s"]
    Store --> Presign["S3PresignInterceptor<br/>rewrite S3 URLs · 1h signed"]
    Presign --> Res["JSON response"]
```

The global `S3PresignInterceptor` walks every response body and swaps any raw S3 URL for a time-limited signed URL, so the bucket itself never has to be public.

---

## Data Model

PostgreSQL with `pgvector`. `Listing.embedding` holds a 768-dimension Gemini vector used for semantic search and recommendations.

### Marketplace core

```mermaid
erDiagram
    User ||--o{ Listing : "sells"
    User ||--o{ Interaction : "swipes"
    User ||--o{ ListingView : "views"
    User ||--o{ Offer : "makes"
    User ||--o{ Transaction : "buys or sells"
    Listing ||--o{ ListingImage : "has"
    Listing ||--o{ Interaction : "receives"
    Listing ||--o{ ListingView : "tracked by"
    Listing ||--o{ Offer : "receives"
    Listing ||--o{ Transaction : "settled by"

    User {
        string id PK
        string clerkUserId UK
        string email UK
        string username UK
        string university
        boolean isEduVerified
        string stripeAccountId UK
        boolean stripeAccountLinked
        enum role "USER | ADMIN | MODERATOR"
        boolean isBanned
    }

    Listing {
        string id PK
        string sellerId FK
        string title
        string description
        float price
        enum category "DORM | SUBLEASE | CLOTHES | SCHOOL | LEISURE | ACCESSORIES | SERVICES | OTHER"
        enum status "ACTIVE | SOLD | REMOVED | PENDING_PAYMENT | RESERVED"
        vector embedding "768-dim Gemini"
        boolean acceptsDirectPayment
        boolean acceptsProtectedPayment
        string location
    }

    ListingImage {
        string id PK
        string listingId FK
        string url "S3 object URL"
    }

    Interaction {
        string id PK
        string userId FK
        string listingId FK
        enum type "LIKE | SKIP"
    }

    ListingView {
        string id PK
        string userId FK
        string listingId FK
        datetime viewedAt
    }

    Offer {
        string id PK
        string buyerId FK
        string listingId FK
        float price
        enum status "PENDING | ACCEPTED | REJECTED | CANCELLED"
    }

    Transaction {
        string id PK
        string listingId FK
        string buyerId FK
        string sellerId FK
        int amount "cents"
        enum paymentMethod "DIRECT | STRIPE"
        enum paymentStatus "UNPAID | PAID_HELD | RELEASED_TO_SELLER"
        enum orderStatus "PENDING_MEETUP through COMPLETED"
        string stripePaymentIntentId UK
        string meetupCode "6 digits"
        datetime meetupCodeExpiresAt
        datetime listingHoldReleasedAt
        datetime stripeReleasedAt
        enum meetupStatus "NONE | PROPOSED | ACCEPTED | CANCELLED"
    }
```

### Chat, community, and trust

```mermaid
erDiagram
    User ||--o{ ConversationMember : "joins"
    Conversation ||--o{ ConversationMember : "includes"
    Conversation ||--o{ Message : "contains"
    User ||--o{ Message : "sends"
    Message ||--o{ Message : "replies to"
    User ||--o{ Post : "authors"
    Post ||--o{ PostLike : "receives"
    Post ||--o{ PostComment : "receives"
    User ||--o{ Review : "gives and receives"
    User ||--o{ Notification : "receives"
    User ||--o{ Report : "files and is reported"

    Conversation {
        string id PK
        datetime createdAt
    }

    ConversationMember {
        string id PK
        string conversationId FK
        string userId FK
    }

    Message {
        string id PK
        string conversationId FK
        string senderId FK
        string content
        array imageUrls
        boolean isRead
        string listingId FK "optional context"
        string replyToId FK "optional thread"
    }

    Post {
        string id PK
        string authorId FK
        string content
        enum postType "DISCUSSION | EVENT | CHECK_IN | LOOKING_FOR"
        array imageUrls
        boolean isAnonymous
    }

    Review {
        string id PK
        string reviewerId FK
        string revieweeId FK
        int rating
        string comment
    }

    Notification {
        string id PK
        string userId FK
        string actorId FK
        enum type "FOLLOW | LIKE | COMMENT | PURCHASE | OFFER | WARNING"
        boolean isRead
        string linkUrl
    }

    Report {
        string id PK
        string reporterId FK
        string reportedUserId FK
        string listingId FK
        string reason
        string status
    }
```

Uniqueness constraints keep the data honest: `Interaction` and `ListingView` are unique per `(userId, listingId)`, `ConversationMember` is unique per `(conversationId, userId)`, and `PostLike` is unique per `(postId, userId)`.

---

## How It Works

### Authentication and .edu Gating

Orbit never stores passwords. Supabase Auth issues the JWT, and the backend enforces the student-only rule in two independent places.

```mermaid
sequenceDiagram
    participant U as Student
    participant FE as Next.js
    participant A as Supabase Auth
    participant API as NestJS
    participant DB as PostgreSQL

    U->>FE: Sign up with university email
    FE->>FE: Reject if email does not end in .edu
    FE->>API: POST /auth/signup/send
    API->>U: 6-digit code by email
    U->>FE: Enter the code
    FE->>API: POST /auth/signup/verify
    API->>A: Create confirmed Auth user (orbit_edu_verified)
    FE->>A: Sign in with password
    A-->>FE: Access token
    FE->>API: GET /users/me (Bearer JWT)
    API->>A: Verify JWT via JWKS
    API->>API: Reject if email is not .edu (403)
    API->>API: Reject if the RDS user is banned (403)
    API->>DB: Find or create local user by clerkUserId; set isEduVerified if claim is true
    DB-->>API: User row or 409 if the email already belongs to another Orbit account
    API-->>FE: Profile
```

Existing Clerk accounts are not migrated. `GET /users/me` looks up the Supabase UUID in `clerkUserId`. If that email already belongs to a different Orbit row, the API returns 409 and does not attach the old listings, chats, or payments.

Account deletion removes the Supabase Auth user with the backend secret key first. If that Auth delete fails, the RDS row stays unchanged. After Auth is gone, Orbit anonymizes the matching Postgres user instead of deleting the row and keeps that user's listings, posts, and messages. The handler keeps `clerkUserId` so a still-valid access token cannot create a new row, rewrites `email`, `name`, `username`, `bio`, and `avatarUrl`, sets `stripeAccountLinked` to false, and keeps `stripeAccountId` so capture, cancel, and refund can still find a seller-account PaymentIntent.

Supabase Auth is the sign-in provider on web, Expo, and NestJS.
The NestJS API verifies the Supabase access token and still rejects non-`.edu` emails.
First-time sign-up sends a 6-digit code and creates the Auth user only after that code matches.
Signup codes live in Redis for 15 minutes.
The mailer uses Brevo when `BREVO_API_KEY` and a verified from address are set, and Resend if Brevo is unset or the Brevo send fails.
Marketplace rows stay on the shared RDS database.
`User.clerkUserId` stores the Supabase user UUID.
Contributor setup lives in `supabase/README.md` in the source repository.

### Creating a Listing

Photo-assisted drafting is optional and runs before the listing is submitted. Listing creation checks JPEG or PNG files with AWS Rekognition before uploading them to S3, then embeds the listing text for discovery. Chat images, community post images, and profile photos also pass through image moderation.

```mermaid
sequenceDiagram
    participant U as Seller
    participant FE as Frontend
    participant API as ListingsController
    participant R as AWS Rekognition
    participant S3 as Amazon S3
    participant G as Gemini
    participant DB as PostgreSQL

    opt AI assist
        U->>FE: Upload a photo
        FE->>API: POST /listings/ai-suggest
        API->>G: gemini-3.5-flash-lite (vision)
        G-->>API: title, description, price, category
        API-->>FE: Prefilled draft
    end

    U->>FE: Confirm details
    FE->>API: POST /listings (multipart, up to 6 JPEG/PNG images, 5 MB each)
    API->>API: ValidationPipe checks CreateListingDto
    API->>R: Screen all images
    loop each approved image
        API->>S3: Upload object
        S3-->>API: Object URL
    end
    API->>DB: INSERT Listing + ListingImage rows
    DB-->>API: Listing id
    API->>G: Embed "title. description"
    G-->>API: 768-dim vector
    API->>DB: UPDATE embedding = vector
    API-->>FE: Created listing
```

Embedding failures are caught and logged rather than failing the write. The listing still exists, and `POST /listings/backfill` re-embeds every listing so search uses the current `gemini-embedding-2` vectors.

### Search and Discovery

Three different discovery paths share the same vector column.

```mermaid
flowchart TD
    subgraph semantic["Semantic search · GET /listings/recommendations"]
        Q["Query text"] --> QE["Gemini embedding"]
        QE --> VS["ORDER BY embedding &lt;=&gt; query::vector<br/>cosine distance in pgvector"]
        VS --> SR["Ranked listings"]
    end

    subgraph swipe["Swipe feed · GET /listings"]
        SF["Active listings"] --> F1["Exclude my own listings"]
        F1 --> F2["Exclude anything I already swiped"]
        F2 --> Batch["Return a batch of 10 cards"]
        Batch --> Act["POST /listings/:id/swipe<br/>upsert LIKE or SKIP"]
    end

    subgraph recs["Personalized · GET /listings/recommended"]
        Likes["My LIKE interactions"] --> Vecs["Fetch their embeddings"]
        Vecs --> Avg["Average into a taste vector"]
        Avg --> Near["Nearest neighbors, excluding seen and own items"]
        Near --> Out["Recommended listings"]
    end

    Act -.->|"feeds"| Likes
```

Plain browsing (`GET /listings/all`) stays a straightforward indexed Prisma query, cached in Redis for 60 seconds.

### Real-Time Chat

Messages travel over Socket.io. Each authenticated socket joins a private room named after its auth user ID, so the server can push to a specific person across devices.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant GW as ChatGateway
    participant DB as PostgreSQL
    participant G as Gemini
    participant S as Seller

    B->>GW: connect, then emit "authenticate"
    GW->>GW: WsClerkAuthGuard verifies JWT
    GW->>GW: socket.join(clerkUserId)

    B->>GW: emit "send_message" {conversationId, content}
    GW->>DB: Verify membership, insert Message
    DB-->>GW: Saved message
    GW-->>B: emit "receive_message"
    GW-->>S: emit "receive_message"

    par AI meetup detection (non-blocking)
        GW->>GW: Regex prefilter for time and place words
        GW->>G: LangChain structured output (zod schema)
        G-->>GW: {isMeetupProposal, location, time}
        alt Proposal detected
            GW-->>S: emit "ai_meetup_suggestion"
        end
    end

    S->>GW: emit "mark_read"
    GW->>DB: Verify membership, flag messages as read
    GW-->>B: emit "messages_read"
```

The regex prefilter limits which chat messages reach Gemini. Meetup detection defaults to `gemini-3.5-flash-lite` and supports a `GEMINI_FLASH_MODEL` override. The inbox counts unread messages received from other participants.

A saved chat message also writes a COMMENT inbox row with `linkUrl` `/chat/:id` for the other members, unless the caller passes `notify: false`.
Offer create still posts a chat line with `notify: false`, so the seller gets an OFFER inbox row instead of a duplicate chat row.
The Prisma `NotificationType` enum has FOLLOW, LIKE, COMMENT, PURCHASE, OFFER, and WARNING, and no MESSAGE or MEETUP type, so chat rows reuse COMMENT and the shared RDS schema stays unchanged.

### Notifications and iOS push

`createNotification` writes the inbox row, emits `new_notification` on the recipient's socket room, and sends an Expo push with the unread badge.
Preference flags gate both the inbox row and the push: COMMENT with `/chat/` uses `notifyMessages`, other COMMENT uses `notifyComments`, OFFER uses `notifyReminders`, and PURCHASE uses `notifyMeetups`.
Meetup start, propose, accept, and cancel write PURCHASE rows whose bodies omit the six-digit meetup code.
The iOS app stores the Expo token through `POST /notifications/push-token` and removes it on sign-out with `DELETE /notifications/push-token`.
Tokens live in Redis under `orbit:expo-push:*` so the shared RDS schema stays unchanged.
Tapping a push opens the matching Orbit screen from `linkUrl`.
When `linkUrl` is missing, `LIKE` and `COMMENT` notifications open the Community tab (`/(tabs)/community`), and other types open `/notifications`.
Offer taps stay on `/offers`.
Meetup taps stay on `/purchase-history`.
New reservation taps open `/purchase-history?tab=selling`, and `/purchase-history` query strings are preserved.

### Secure Meetup Verification

For in-person handoffs, the buyer holds a code and the seller enters it. Neither side can confirm alone. Transaction responses include `meetupCode` only for the buyer, so a seller cannot read the handoff code from the API.

```mermaid
sequenceDiagram
    participant S as Seller
    participant API as TransactionsService
    participant GW as ChatGateway
    participant B as Buyer

    S->>API: POST /transactions/start-meetup
    API->>API: Generate 6-digit code, 24h expiry
    API->>API: orderStatus = MEETING_STARTED
    API-->>GW: sendMeetupCode
    GW-->>B: emit "meetup_code_created"
    Note over S,API: Seller order views omit meetupCode

    Note over S,B: They meet in person on campus

    B->>S: Reads the code aloud
    S->>API: POST /transactions/verify-meetup-code
    alt Code matches and has not expired
        API->>API: DIRECT: MEETUP_CONFIRMED; STRIPE: capture, COMPLETED, listing SOLD
        API->>API: Clear meetup code
        API-->>GW: sendMeetupConfirmed
        GW-->>B: emit "meetup_confirmed"
        GW-->>S: emit "meetup_confirmed"
    else Expired
        API-->>S: Rejected, held Stripe funds are not captured
    else Wrong code
        API-->>S: Rejected, attempt counter incremented
    end
```

Meetups can also be scheduled ahead of time on a live reservation. The `propose`, `accept`, and `cancel` endpoints drive the `MeetupStatus` field and push `meetup_update` events to the other party.

### Protected Payments

Protected checkout authorizes the buyer’s card at checkout and captures the payment after the meetup code is verified. New PaymentIntents are destination charges on the Orbit platform account with manual capture. Stripe charges its processing fee to the platform. The application fee passes the estimated processing cost to the seller (2.9% plus $0.30, capped below the charge amount). New sellers onboard through Stripe Connect Express and must be enabled for payouts with an active transfers capability.

Checkout returns `stripeAccountId` as null for new destination charges. Older in-flight direct charges return the connected account ID so the client confirms the PaymentIntent on the account that owns it.

```mermaid
sequenceDiagram
    participant B as Buyer
    participant FE as Checkout page
    participant API as PaymentsService
    participant St as Stripe
    participant DB as PostgreSQL

    Note over API,St: Seller has already completed Stripe Connect onboarding.<br/>iOS onboarding returns through FRONTEND_URL /stripe/connect/return, then orbit://stripe-connect.

    B->>FE: Open checkout
    FE->>API: POST /payments/intent {listingId}
    API->>DB: Expire unpaid Stripe checkouts older than 15 minutes for this listing
    alt Buyer already has an open checkout
        API->>DB: Reuse that checkout
        API-->>FE: existing clientSecret and stripeAccountId
    else New checkout
        API->>DB: Validate listing, seller Connect account, accepted offer
        API->>DB: Claim the listing ACTIVE to PENDING_PAYMENT<br/>and create Transaction = PENDING_PAYMENT
        API->>St: Create platform PaymentIntent<br/>manual capture · Express destination<br/>estimated processing fee
        St-->>API: clientSecret
        API->>DB: Attach the PaymentIntent to the checkout
        API-->>FE: clientSecret and null stripeAccountId
    end

    FE->>St: Confirm using the returned PaymentIntent account context
    St-->>API: Webhook payment_intent.amount_capturable_updated
    API->>DB: Only from PENDING_PAYMENT:<br/>paymentStatus = PAID_HELD<br/>orderStatus = PAID_PENDING_MEETUP<br/>Listing = RESERVED

    Note over B,St: Meetup happens and the code is verified

    API->>St: Capture PaymentIntent after the live meetup code is verified
    St-->>API: Capture succeeds and Stripe transfers seller proceeds
    API->>DB: paymentStatus = RELEASED_TO_SELLER<br/>orderStatus = COMPLETED, Listing = SOLD
```

An unpaid Stripe checkout holds the listing for 15 minutes. Reloading checkout returns the same open PaymentIntent with `clientSecret` and `stripeAccountId`, and reloading after authorization still returns those fields. A 60-second sweep, a later checkout, or Stripe `payment_intent.canceled` expires that unpaid checkout after 15 minutes, and the listing can be reserved again. `payment_intent.payment_failed` cancels the unpaid checkout. Either the buyer or the seller can cancel an open reservation with `POST /transactions/:id/cancel`. A paid Stripe hold is refunded; an unpaid checkout is cancelled. A later Stripe cancel of an already authorized hold leaves that paid reservation in place until a party cancels it. When a closed checkout actually returns its listing to the seller, it records `listingHoldReleasedAt`. Closed checkouts whose listing is already back with the seller, including listings that are already `ACTIVE`, are stamped the same way. The close that still owns a `RESERVED` hold relists it with that close. After the checkout is closed, an unproven `RESERVED` listing stays `RESERVED` on cancel retry, the 60-second sweep, payment recovery, payment intent, and direct reservation. A leftover `PENDING_PAYMENT` hold can still be relisted on those paths. A later seller-set `RESERVED` listing with no open checkout stays `RESERVED`. A later checkout can relist its own hold when no occupying order remains, even if an earlier closed checkout on the same listing still has an unreleased Stripe PaymentIntent. That earlier PaymentIntent is retried on the earlier checkout, including by the 60-second sweep when the listing is already `ACTIVE`. When that PaymentIntent is canceled, fully refunded, or otherwise no longer holding funds, the checkout records `stripeReleasedAt`. Later sweeps, payment intent, direct reservation, unpaid-checkout recovery, and cancel retry skip a checkout that already has that mark.

The full order state machine covers both the direct-payment path (cash in person) and the protected card path:

```mermaid
stateDiagram-v2
    [*] --> PENDING_PAYMENT: Stripe checkout started
    [*] --> PENDING_MEETUP: Direct reservation

    PENDING_PAYMENT --> PAID_PENDING_MEETUP: payment_intent.amount_capturable_updated
    PENDING_PAYMENT --> CANCELLED: payment failed or reservation cancelled
    PENDING_PAYMENT --> EXPIRED: unpaid hold timed out after 15 minutes or payment_intent.canceled

    PENDING_MEETUP --> MEETING_STARTED: Seller requests code
    PENDING_MEETUP --> CANCELLED: Reservation cancelled
    PAID_PENDING_MEETUP --> MEETING_STARTED: Seller requests code
    PAID_PENDING_MEETUP --> REFUNDED: Reservation cancelled

    MEETING_STARTED --> MEETUP_CONFIRMED: Buyer's code verified
    MEETING_STARTED --> EXPIRED: Code expired after 24h
    MEETING_STARTED --> CANCELLED: Direct reservation cancelled
    MEETING_STARTED --> REFUNDED: Paid reservation cancelled

    MEETUP_CONFIRMED --> COMPLETED_BY_SELLER: Seller marks sold
    MEETUP_CONFIRMED --> COMPLETED: Escrow captured

    COMPLETED_BY_SELLER --> COMPLETED
    COMPLETED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
    REFUNDED --> [*]
```

---

## How Redis Is Used

One Redis instance backs four separate concerns. Production runs it on an ElastiCache replication group with in-transit encryption. The API turns TLS on for `*.cache.amazonaws.com` and authenticates with `REDIS_AUTH_TOKEN`.

```mermaid
graph LR
    Redis[("ElastiCache Redis<br/>TLS · AUTH token")]

    subgraph c1["1 · Response cache"]
        CM["CacheModule + CacheInterceptor<br/>TTL 60s"]
        CM --> Routes["/listings/all<br/>/listings/:id<br/>/listings/hot<br/>/listings/recommendations"]
    end

    subgraph c2["2 · Rate limiting"]
        TH["ThrottlerGuard (global)<br/>ThrottlerStorageRedisService"]
        TH --> Limit["100 requests / 60s per IP<br/>shared across all API instances"]
    end

    subgraph c3["3 · Job queue"]
        BQ["BullMQ"]
        BQ --> W["image-optimization worker<br/>upload-queue"]
    end

    subgraph c4["4 · Expo push tokens"]
        PT["PushTokenStore"]
        PT --> Keys["orbit:expo-push:user:*<br/>orbit:expo-push:token:*"]
    end

    Redis --- CM
    Redis --- TH
    Redis --- BQ
    Redis --- PT
```

Keeping the throttle counter in Redis rather than in memory means the limit stays correct when the API runs as more than one container.

Listing cache entries use the `listings` namespace, so clearing them after a listing write leaves rate-limit, BullMQ, and Expo push-token keys on the same Redis instance.

---

## API Reference

All routes are served from the backend root (`http://localhost:3000` in development). Routes marked 🔒 require a Supabase Bearer token from a `.edu` account.

### Users and auth

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/users/me` 🔒 | Fetch or create the caller's profile; 409 if the email already belongs to another Orbit account |
| `PATCH` | `/users/me` 🔒 | Update profile and preference fields; rejects unknown or privileged fields and duplicate usernames |
| `POST` | `/users/me/avatar` 🔒 | Upload a profile photo (`image` multipart field); persist the unsigned URL without the presigned query string |
| `GET` | `/users/search?q=` 🔒 | Search students |
| `GET` | `/users/:id` 🔒 | Public profile |
| `GET` | `/users/:id/followers` · `/following` 🔒 | Follow graph |
| `POST` | `/users/:id/follow` 🔒 | Toggle follow |
| `POST` | `/auth/signup/send` · `/verify` | Send a 6-digit signup code, then create the confirmed Auth user |
| `POST` | `/users/verify-edu/send` · `/verify` 🔒 | Send and check a 6-digit `.edu` verification code |
| `DELETE` | `/users/me` | Delete the signed-in Auth account first, then anonymize the local row |
| `POST` | `/webhooks/supabase` | Supabase Auth user sync |
| `GET` | `/health` | Liveness probe |

### Listings

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/listings/all?category=&q=` | Browse listings (cached) |
| `GET` | `/listings/:id` | Listing detail (cached) |
| `GET` | `/listings/recommendations?q=` | Semantic vector search (cached) |
| `GET` | `/listings` 🔒 | Swipe feed |
| `GET` | `/listings/hot` 🔒 | Trending listings (cached) |
| `GET` | `/listings/recommended` 🔒 | Personalized by swipe history, excluding own listings (including fallbacks) |
| `GET` | `/listings/viewed` · `/my-listings` · `/wishlist` · `/wishlist-count` 🔒 | Personal views (`viewed` excludes own listings) |
| `POST` | `/listings` 🔒 | Create with up to 6 JPEG/PNG images, 5 MB each |
| `POST` | `/listings/ai-suggest` 🔒 | Draft listing fields from a photo |
| `POST` | `/listings/:id/view` · `/:id/swipe` 🔒 | Record view or LIKE/SKIP |
| `PUT` · `DELETE` | `/listings/:id` 🔒 | Update or remove (owner only) |
| `POST` | `/listings/backfill` 🔒 | Re-embed every listing with the current embedding model (admin only) |

### Chat and community

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/chat/conversation/:otherUserId` 🔒 | Open or reuse a conversation |
| `GET` | `/chat/inbox` · `/chat/inbox/:id` 🔒 | Conversation list; history requires membership |
| `GET` | `/chat/unread-count` 🔒 | Unread badge |
| `POST` | `/chat/message/:conversationId/images` 🔒 | Send up to 5 JPEG/PNG images, 5 MB each; requires membership |
| `GET` · `POST` | `/posts` 🔒 | Community feed and posting |
| `POST` | `/posts/:id/like` · `/:id/comment` 🔒 | Engage with a post |
| `GET` | `/notifications` · `/unread-count` 🔒 | Notification feed |
| `POST` | `/notifications/push-token` 🔒 | Store an `ExponentPushToken[...]` for the signed-in user in Redis |
| `DELETE` | `/notifications/push-token` 🔒 | Remove that Expo token for the signed-in user |
| `PATCH` | `/notifications/read-all` · `/:id/read` 🔒 | Mark as read |
| `POST` | `/reviews` · `GET /reviews/user/:id` 🔒 | Seller ratings |
| `POST` | `/reports` 🔒 | Report a user or listing |

### Commerce

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/offers` 🔒 | Make an offer |
| `GET` | `/offers/me/sent` · `/me/received` 🔒 | Offer inbox |
| `PATCH` | `/offers/:id/accept` · `/:id/reject` 🔒 | Respond to an offer |
| `POST` | `/transactions/direct-reservation` 🔒 | Reserve for cash handoff |
| `POST` | `/transactions/:id/cancel` 🔒 | Cancel an open reservation; refunds a held Stripe payment |
| `POST` | `/transactions/start-meetup` 🔒 | Issue a meetup code to the buyer |
| `POST` | `/transactions/verify-meetup-code` 🔒 | Confirm the handoff; rejects expired codes |
| `POST` | `/transactions/:id/meetup/propose` · `/accept` · `/cancel` 🔒 | Schedule a meetup on a live reservation |
| `GET` | `/transactions/active/seller` · `/active/buyer` · `/history` 🔒 | Order views; `meetupCode` is returned only to the buyer |
| `POST` | `/payments/connect` · `GET /payments/connect/status` 🔒 | Stripe Connect Express onboarding for seller payouts. `{ "client": "ios" }` returns through the web handoff pages and the Orbit app scheme. |
| `POST` | `/payments/intent` 🔒 | Create or reuse a manual-capture PaymentIntent. Null `stripeAccountId` selects the platform account. A connected account ID supports legacy direct charges |
| `POST` | `/payments/webhook` | Stripe authorization, failure, and cancel events, including connected-account events. Verified with `STRIPE_WEBHOOK_SECRET` or `STRIPE_CONNECT_WEBHOOK_SECRET` |

### WebSocket events

| Direction | Event | Payload |
|---|---|---|
| Client → Server | `authenticate` | Bearer token; joins a private room and acks `{ ok: true }` |
| Client → Server | `send_message` | `{ conversationId, content, listingId?, replyToId? }` |
| Client → Server | `mark_read` | `{ conversationId }` |
| Server → Client | `receive_message` | The saved message |
| Server → Client | `message_images_uploaded` | The saved image message after upload |
| Server → Client | `new_notification` | The saved inbox row |
| Server → Client | `messages_read` | `{ conversationId }` |
| Server → Client | `ai_meetup_suggestion` | Detected location and time |
| Server → Client | `meetup_code_created` | `{ transactionId, listingId, buyerId, sellerId, code, expiresAt, message }` |
| Server → Client | `meetup_confirmed` · `meetup_update` | Transaction state change |
| Server → Client | `follow_update` | `{ targetId, targetClerkUserId, followerId, followerClerkUserId, following, targetFollowersCount, actorFollowingCount }` |

---

## Getting Started

Local development requires a checkout of the application source.

### Prerequisites

- Node.js 22.13+ or 24.3+ (verified on v24). Expo SDK 58 requires that range.
- Docker, for local Postgres. Redis is Amazon ElastiCache (`infra/elasticache-waf.yml`). A machine without AWS can use Homebrew Redis with `REDIS_HOST=localhost` and `REDIS_TLS=false`.
- API keys: Supabase Auth, Stripe, Google Gemini, AWS (S3 and Rekognition), and Mapbox

### 1. Start local infrastructure

From the root of your source checkout, run the following command.

```bash
docker compose up -d        # pgvector Postgres on :5433. Redis is ElastiCache.
```

### 2. Environment variables

Copy the examples and fill in your keys:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp mobile/.env.example mobile/.env
```

`backend/.env.example` lists every variable the API reads. A few to know about:

- `CORS_ORIGINS`: comma-separated web origins allowed to call the REST API and Socket.io server. Defaults to `http://localhost:3001`. Set it to your deployed frontend URL in production. The native mobile app sends no `Origin` header, so CORS doesn't affect it.
- `THROTTLE_LIMIT`: requests per minute per IP (default 100). Raise it only for local load tests. Code-verification, email, and AI endpoints have their own stricter limits.
- `REDIS_URL`: hosted Redis URL from Railway, Render, or Fly. When set, it overrides `REDIS_HOST`.
- `REDIS_HOST` / `REDIS_AUTH_TOKEN`: ElastiCache primary endpoint and AUTH token. TLS is on for `*.cache.amazonaws.com`. Put the token in when you have it.
- `BREVO_API_KEY` / `BREVO_FROM`: Brevo key and verified sender for signup and `.edu` codes. If Brevo is unset or the send fails, Orbit uses Resend.
- `RESEND_FROM`: verified sender for the Resend backup. The Resend test domain is refused.

### 3. Backend

```bash
cd backend
npm install --legacy-peer-deps    # required: a transitive peer dep still targets Nest 10
npx prisma generate
npx prisma migrate deploy         # fresh local database only, never shared RDS
npm run start:dev                 # http://localhost:3000
```

Public HTTPS deploy uses the repo `Dockerfile`. The container listens on `PORT` and `0.0.0.0`, and `GET /health` is the host health check. Set `REDIS_URL` or `REDIS_HOST`, `FRONTEND_URL` to the live web origin used by Stripe Connect return pages, `CORS_ORIGINS` for that origin, and Brevo as the primary mail sender with Resend as backup. Do not run Prisma migrations against the shared RDS database from the deploy host.

### 4. Frontend

```bash
cd frontend
npm install
PORT=3001 npm run dev             # http://localhost:3001
```

The backend owns port 3000, so pin the frontend to 3001 or Next.js will drift to another port.

### 5. Mobile (optional)

```bash
cd mobile
npm install --legacy-peer-deps
npx expo start
```

---

## Load Testing

`load-tests/backend.k6.js` drives the public listings feed with [k6](https://k6.io/): a 20-second ramp to 500 virtual users, a 40-second plateau, then a ramp down.

```bash
brew install k6

# Start the API with the rate limit raised so the run measures handler
# latency rather than 429 responses
(cd backend && THROTTLE_LIMIT=100000 npm run start:dev)

# In another terminal at the repository root
k6 run load-tests/backend.k6.js
```

`load-tests/stripe-transactions.k6.js` creates 1,000 Stripe PaymentIntents in test mode (USD, manual capture, the same shape Orbit uses for protected payments). It calls Stripe's API directly and does not write listings or transactions. Live keys are refused. Put a test secret key in first:

```bash
k6 run -e STRIPE_SECRET_KEY=sk_test_replace_me load-tests/stripe-transactions.k6.js
```

`ITERATIONS` defaults to 1000. The run leaves uncaptured test-mode PaymentIntents on the Stripe account.

Results from a run of 1,000 test-mode PaymentIntents (5 virtual users, unconfirmed $5.00 USD, manual capture). These numbers are Stripe's latency, because the script calls Stripe's API directly:

| Metric | Value |
|---|---|
| PaymentIntents created | 1,000 |
| Failed requests | 0.00% |
| Throughput | ~10.9 req/s |
| Wall clock | 1m 32s |
| Median latency | 238 ms |
| Average latency | 255 ms |
| **p95 latency** | **307 ms** |
| p99 latency | 355 ms |
| Max latency | 2.2 s |

All three thresholds passed: failure rate under 1%, p95 under 2.5 seconds, and 1,000 successes.

Results from a local run against `GET /listings/all`:

| Metric | Value |
|---|---|
| Virtual users | 500 |
| Requests | 27,630 |
| Failed requests | 0.00% |
| Throughput | ~390 req/s average, ~500 req/s at plateau |
| Median latency | 3.5 ms |
| **p95 latency** | **6.4 ms** |
| p99 latency | 8.7 ms |
| Max latency | 30.8 ms |

Read this in context: the run hits `localhost`, so there is no network round trip, and the listings payload is served from the warm Redis cache. The same endpoint takes roughly 900 ms on a cold cache. The script asserts both the status code and the response body size, so cached 200s cannot be confused with fast rejections.

---

## CI/CD

GitHub Actions runs on every push and pull request against `main`:

```mermaid
flowchart LR
    Push["Push or PR to main"]

    subgraph BE["job: backend-test"]
        direction TB
        B1["npm ci --legacy-peer-deps"] --> B2["npx prisma generate"]
        B2 --> B3["npm run build"]
        B3 --> B4["npm run test:cov (Jest)"]
    end

    subgraph FE["job: frontend-build"]
        direction TB
        F1["npm ci"] --> F2["npm run lint (ESLint)"]
        F2 --> F3["next build"]
    end

    subgraph MO["job: mobile-check"]
        direction TB
        M1["npm ci --legacy-peer-deps"] --> M2["npm run typecheck (tsc)"]
    end

    Push --> B1
    Push --> F1
    Push --> M1
```

Most backend unit tests mock Prisma, Stripe, Supabase, S3, and Gemini. The backend-test job still starts pgvector Postgres and Redis because the migration, cache, and queue tests need those services.

The web client is hosted on Vercel. The backend CD workflow runs after successful CI on `main` or by manual dispatch. It assumes an AWS role through GitHub OIDC, pushes a commit-tagged ARM64 image to Amazon ECR, updates the ECS Express Gateway service, and waits for it to stabilize. Postgres runs on Amazon RDS, Redis on ElastiCache, and uploads on S3. The infrastructure template in `infra/elasticache-waf.yml` defines ElastiCache and a regional web ACL.
