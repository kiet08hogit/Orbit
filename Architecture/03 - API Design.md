# Orbit API Design

This note captures the initial design. See the [current implementation](../README.md#api-reference).

Auth / Users
GET    /users/me
PATCH  /users/me

Listings
GET    /listings
GET    /listings/:id
POST   /listings
PATCH  /listings/:id
DELETE /listings/:id

Posts
GET    /posts
POST   /posts
DELETE /posts/:id

Interactions
POST   /interactions
GET    /interactions/me

Chat
POST   /conversations
GET    /conversations
GET    /conversations/:id/messages
WS     /chat
