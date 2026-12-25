# Supabase Auth

Orbit signs in with Supabase Auth.
The `.edu` gate stays in the web and Expo sign-up forms, the signed-in web layout, and the NestJS HTTP and Socket guards.

Marketplace tables stay on the shared RDS database.
`User.clerkUserId` stores the Supabase user UUID.

## Env vars

Web:

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

Expo:

```
EXPO_PUBLIC_SUPABASE_URL=
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
```

Backend only:

```
SUPABASE_URL=
SUPABASE_PUBLISHABLE_KEY=
SUPABASE_SECRET_KEY=
SUPABASE_WEBHOOK_SECRET=
```

Never put the secret or service role key in web or Expo env.

Account deletion and admin bans use `SUPABASE_SECRET_KEY`.
