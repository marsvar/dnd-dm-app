# DnD DM App

A DM-first tool for running live D&D 5e sessions (theatre-of-the-mind). Built for speed and reliability at the table — the kind you'd trust with 6 players and a noisy room.

## What it does

- **Campaigns** — organise sessions, track party members across encounters
- **Encounter builder** — assemble encounters from the SRD bestiary; add monsters with average or rolled HP
- **Combat tracker** — event-driven initiative order, HP tracking, conditions, death saves, inspiration, undo
- **Notes & log** — session notes and an auto-generated combat event log
- **Player companion** — account-based player access with character sheet editing, skill/save/ability display, and a live encounter view during combat

All game data is stored locally in your browser (`localStorage`) and synced to the cloud when signed in. The cloud is the source of truth (normalized Supabase tables + RLS), and localStorage is a fast cache.

## Who it's for

Dungeon Masters running tabletop D&D sessions who want a fast, reliable digital tracker without the cognitive overhead of a full virtual tabletop.

## Getting started

```bash
npm install
cp .env.example .env.local
npm run dev
```

Before starting, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`. Without them, DM pages return a 500 error. Invites also need `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose it to the browser). Supabase pauses inactive Free Plan projects, so resume the project if login stops working.

Open [http://localhost:3000](http://localhost:3000).

Sign up or log in with email and password. You see the campaigns you lead and the campaigns you play in, and your role follows the one you open. Players join with an invite link, which can include the character they will play.

## Other commands

```bash
npm run build   # production build
npm run lint    # lint check
npm test        # run tests
```

## Architecture

See [CLAUDE.md](./CLAUDE.md) for full architecture details, design system, and development conventions.

The roadmap is in [docs/ROADMAP.md](./docs/ROADMAP.md).

## Player onboarding wizard

- Invite token exchange with short-lived context cookies.
- Welcome + choose wizard with Create/Import paths.
- Context TTL heartbeat + cleanup and recovery for assignments.

## Tech stack

- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS v4
- Supabase (auth + cloud sync)
- Zustand (client state)
- Radix UI (dialogs)
- lucide-react (icons)
- localStorage cache + normalized Supabase tables for persistence

## Content

Monster and rules data is sourced from the D&D 5e Systems Reference Document (SRD). No copyrighted content from core rulebooks.
