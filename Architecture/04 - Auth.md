# Orbit - Authentication and Authorization

## Authentication Provider

Orbit uses:

- Supabase Auth for sign-in, session management, and JWT creation

The backend does not manage passwords directly.
NestJS verifies the Supabase access token with the project JWKS and issuer.
`User.clerkUserId` stores the Supabase user UUID.
Marketplace rows stay on the shared RDS database.
Setup lives in `supabase/README.md`.

---

## .edu Access

Only students with a `.edu` email can use the platform.

Sign-up and sign-in refuse non-`.edu` emails.
The signed-in web layout blocks a non-`.edu` session.
NestJS HTTP and Socket guards reject non-`.edu` tokens and banned users.

Existing Clerk accounts are not migrated.
A Supabase signup that reuses an existing Orbit email is refused.

Account deletion removes the Supabase Auth user first, then anonymizes the RDS row and keeps `clerkUserId`.
