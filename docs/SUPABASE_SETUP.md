# Supabase & Authentication Setup for CineMatch 2.0

This document describes the Supabase database schema, Row Level Security (RLS) requirements, and OAuth / Email redirect URLs expected by CineMatch 2.0 in production.

## 1. Required Database Tables

All user preference persistence and profiles live in the `public` schema with RLS enabled.

### `public.profiles`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `id` | `UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE` | Authenticated user ID |
| `display_name` | `TEXT` | Populated on first sign-in and editable on `/settings` |
| `avatar_url` | `TEXT` | Populated from OAuth metadata where available |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |
| `updated_at` | `TIMESTAMPTZ` | Default `now()` |

### `public.watchlist`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `user_id` | `UUID` | Matches `auth.uid()` |
| `movie_id` | `INTEGER` | Canonical CineMatch ID (MovieLens ID or TMDB-offset ID) |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |
| **Primary Key** | `(user_id, movie_id)` | Prevents duplicate saves |

### `public.favorites`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `user_id` | `UUID` | Matches `auth.uid()` |
| `movie_id` | `INTEGER` | Canonical CineMatch ID (MovieLens ID or TMDB-offset ID) |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |
| **Primary Key** | `(user_id, movie_id)` | Prevents duplicate saves |

### `public.ratings`
| Column | Type | Notes |
| :--- | :--- | :--- |
| `user_id` | `UUID` | Matches `auth.uid()` |
| `movie_id` | `INTEGER` | Canonical CineMatch ID |
| `rating` | `NUMERIC` | `0.5` to `5.0` in half-star (`0.5`) increments |
| `created_at` | `TIMESTAMPTZ` | Default `now()` |
| `updated_at` | `TIMESTAMPTZ` | Default `now()` |
| **Primary Key** | `(user_id, movie_id)` | One active rating per movie per user |

## 2. Row Level Security (RLS)

Enable RLS on all four tables and restrict `SELECT`, `INSERT`, `UPDATE`, and `DELETE` operations strictly to rows where `auth.uid() = user_id` (or `auth.uid() = id` on `public.profiles`). Never use a `SUPABASE_SERVICE_ROLE_KEY` inside the Next.js app.

## 3. Supabase Authentication Redirect URLs

In **Supabase Dashboard → Authentication → URL Configuration**, set:
- **Site URL**: Your production Vercel URL (e.g. `https://<your-project>.vercel.app`)
- **Additional Redirect URLs**:
  - `http://localhost:3000/auth/callback`
  - `http://localhost:3000/auth/recovery`
  - `https://<your-project>.vercel.app/auth/callback`
  - `https://<your-project>.vercel.app/auth/recovery`
  - Optional preview pattern: `https://*-<your-team-or-scope>.vercel.app/auth/callback`
  - Optional preview pattern: `https://*-<your-team-or-scope>.vercel.app/auth/recovery`

If Google OAuth is enabled under **Authentication → Providers → Google**, configure the Authorized JavaScript Origins and Supabase callback URI (`https://<your-supabase-ref>.supabase.co/auth/v1/callback`) inside Google Cloud Console as well.
