-- HomeBase AI — PostgreSQL schema
-- Compatible with Supabase (primary) and Neon (secondary).
-- Run once on a fresh database.  Supabase users: paste this in the SQL editor.
-- Neon users: run via psql or the Neon console.

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS vector;          -- pgvector for semantic search

-- ---------------------------------------------------------------------------
-- Listings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS listings (
    id                    TEXT PRIMARY KEY,           -- e.g. "dublin-2-2bed"
    title                 TEXT NOT NULL,
    description           TEXT NOT NULL,
    price                 INTEGER NOT NULL,            -- monthly rent in EUR
    bedrooms              INTEGER NOT NULL DEFAULT 1,
    bathrooms             INTEGER NOT NULL DEFAULT 1,
    location              TEXT NOT NULL,
    floor                 INTEGER NOT NULL DEFAULT 0,
    distance_to_city_km   NUMERIC(4,1),
    prop_type             TEXT,                        -- Apartment / House / Studio
    duration              TEXT DEFAULT 'Long-term',
    posted_date           DATE,
    days_on_market        INTEGER NOT NULL DEFAULT 0,
    features              TEXT[] NOT NULL DEFAULT '{}',
    image_url             TEXT,
    embedding             vector(1536),               -- text-embedding-3-small / similar
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Full-text search index
CREATE INDEX IF NOT EXISTS listings_fts_idx
    ON listings USING gin(to_tsvector('english', title || ' ' || description));

-- pgvector ANN index (IVFFlat — swap to HNSW for production scale)
CREATE INDEX IF NOT EXISTS listings_embedding_idx
    ON listings USING ivfflat (embedding vector_cosine_ops)
    WITH (lists = 10);

-- ---------------------------------------------------------------------------
-- Tenant Profiles  (one per user — upsert on change)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tenant_profiles (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id          UUID NOT NULL UNIQUE,   -- Supabase auth.users reference
    full_name        TEXT,
    occupation       TEXT,
    annual_income    INTEGER,
    move_in_date     DATE,
    has_pets         BOOLEAN NOT NULL DEFAULT FALSE,
    references_ready BOOLEAN NOT NULL DEFAULT FALSE,
    current_location TEXT,
    personal_pitch   TEXT,
    preferences      JSONB NOT NULL DEFAULT '{}',   -- budget, beds, areas, etc.
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Saved Searches / Alerts
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS alerts (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id          UUID NOT NULL,
    query_text       TEXT NOT NULL,           -- natural-language preference string
    parsed_filters   JSONB NOT NULL DEFAULT '{}',
    is_active        BOOLEAN NOT NULL DEFAULT TRUE,
    last_checked_at  TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS alerts_user_idx ON alerts (user_id);

-- ---------------------------------------------------------------------------
-- Generated Applications
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS applications (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id          UUID NOT NULL,
    listing_id       TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    application_text TEXT NOT NULL,
    acceptance_score INTEGER,
    score_breakdown  JSONB NOT NULL DEFAULT '[]',
    status           TEXT NOT NULL DEFAULT 'draft',  -- draft / sent / accepted / rejected
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS applications_user_idx ON applications (user_id);
CREATE INDEX IF NOT EXISTS applications_listing_idx ON applications (listing_id);

-- ---------------------------------------------------------------------------
-- Viewings
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS viewings (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id          UUID NOT NULL,
    listing_id       TEXT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    scheduled_at     TIMESTAMPTZ,
    status           TEXT NOT NULL DEFAULT 'scheduled',  -- scheduled / completed / cancelled
    viewing_brief    JSONB NOT NULL DEFAULT '{}',        -- cached viewing prep output
    debrief_notes    TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Lease Reviews
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS lease_reviews (
    id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id               UUID NOT NULL,
    listing_id            TEXT REFERENCES listings(id) ON DELETE SET NULL,
    original_filename     TEXT,
    risk_level            TEXT,
    plain_english_summary TEXT,
    flagged_clauses       JSONB NOT NULL DEFAULT '[]',
    rtb_violations        JSONB NOT NULL DEFAULT '[]',
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Seed: insert the 5 mock listings so the app works immediately
-- ---------------------------------------------------------------------------
INSERT INTO listings
    (id, title, description, price, bedrooms, bathrooms, location, floor,
     distance_to_city_km, prop_type, duration, posted_date, days_on_market, features, image_url)
VALUES
    ('dublin-2-2bed',
     'Sunny 2-bed near St. Stephen''s Green',
     'Large second-floor apartment with a modern kitchen, high ceilings, quiet street, and great natural light. Close to Luas and cafes.',
     1850, 2, 1, 'Dublin 2', 2, 1.0, 'Apartment', 'Long-term', '2026-04-13', 3,
     ARRAY['pet friendly','quiet street','near luas','high ceilings','good wifi'],
     'https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1200&q=80'),

    ('dublin-1-1bed',
     'Cozy 1-bed city centre studio',
     'Compact and bright studio apartment, ideal for a single professional. Handy to bus routes, city centre amenities, and has a modern bathroom.',
     1600, 1, 1, 'Dublin 1', 0, 0.3, 'Studio', 'Long-term', '2026-04-10', 6,
     ARRAY['city centre','close to transport','modern bathroom','budget friendly'],
     'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80'),

    ('rathmines-3bed',
     'Spacious 3-bed townhouse in Rathmines',
     'Family-friendly terraced house with garden, large living room, separate dining area, and easy access to schools and parks.',
     2200, 3, 2, 'Rathmines', 1, 3.8, 'House', 'Long-term', '2026-04-12', 4,
     ARRAY['garden','family friendly','school nearby','quiet street','spacious'],
     'https://images.unsplash.com/photo-1519974719765-e6559eac2575?auto=format&fit=crop&w=1200&q=80'),

    ('corkcity-2bed',
     'Bright 2-bed apartment near UCC',
     'Modern 2 bedroom apartment with open-plan living, excellent natural light and short walk to transport and nightlife.',
     1500, 2, 1, 'Cork City', 1, 1.5, 'Apartment', 'Long-term', '2026-04-09', 8,
     ARRAY['near university','modern kitchen','good transport','bright'],
     'https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80'),

    ('galway-1bed',
     'Quiet 1-bed retreat in Galway',
     'One-bedroom apartment with a calm courtyard view, ideal for remote work and easy access to local shops.',
     1300, 1, 1, 'Galway City', 2, 0.8, 'Apartment', 'Long-term', '2026-04-15', 1,
     ARRAY['quiet street','courtyard view','remote work friendly','good light'],
     'https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80')
ON CONFLICT (id) DO NOTHING;
