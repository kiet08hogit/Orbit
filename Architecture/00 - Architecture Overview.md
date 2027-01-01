# Orbit - Architecture Overview

## Product Summary

Orbit is a verified marketplace and community platform for university students.

Core features:
- Buy and sell items
- Offer services such as tutoring, rentals, and quick help
- Community feed for posts, questions, and offers
- Tinder-style swipe discovery for listings
- Real-time chat between students

---

## Initial User Scale

The first release is designed for approximately:

- 20–50 university students
- Single-region deployment
- Simple, maintainable architecture
- Room to scale later if usage grows

---

## High-Level System Architecture

The system contains:

### Frontend
- Next.js + TypeScript
- Next.js web client hosted on Vercel and a separate Expo mobile app
- Handles page rendering, UI, client-side interactions, and requests to the backend

### Backend
- TypeScript backend API
- Deployed to AWS ECS Express Gateway
- Handles:
  - REST API requests
  - Authentication middleware
  - Business logic
  - WebSocket connections for real-time chat

### Authentication
- See `04 - Auth.md`
- Users must have a valid university email

### Database
- Amazon RDS (PostgreSQL)
- Stores:
  - Users
  - Listings
  - Posts
  - Interactions
  - Conversations
  - Messages

### File Storage
- Amazon S3
- Stores listing images and future uploaded files

### Caching, Queues, & Scalability
- Amazon ElastiCache (Redis)
- Current features:
  - Global API Rate Limiting (DDoS Protection)
  - API Payload Caching (Low latency reads)
  - Background Job Queueing (BullMQ) for async tasks

---

## Main Request Flow

General application flow:

1. User opens Orbit in the browser
2. The web client loads from Vercel
3. Frontend sends REST or WebSocket requests to backend
4. Backend verifies the user through Supabase JWT validation
5. Backend executes business logic
6. Data is read from or written to PostgreSQL
7. Approved uploads are stored in Amazon S3 after AWS Rekognition screening

---

## Architecture Diagrams

These Excalidraw files capture the initial design. The [implementation overview](../README.md) describes the current system.

- [High-level system design](High%20Level%20Architecture.excalidraw)
- [Backend components](Backend.excalidraw)
- [Relational data model](DB%20Relation.excalidraw)
- [Core request flows](Core%20Req.excalidraw)
