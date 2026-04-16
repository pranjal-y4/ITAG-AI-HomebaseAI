# HomeBase AI

AI-powered rental assistant for Ireland: search smarter, analyze listing risk, generate better applications, review leases, and prepare for viewings.

## What This App Does

HomeBase AI combines rental listings + market context + LLM workflows in one product flow.

- Persona-aware discovery:
  - `Student` -> student accommodation results
  - `Tourist` -> hotels / top-rated hotel stays
  - `Professional` -> apartment-focused rentals
- Natural language search with AI ranking explanations
- Listing intelligence (price verdict, demand signal, community sentiment)
- Photo analysis (damp, misleading room scale, condition red flags)
- AI application generation + acceptance score breakdown
- Lease review + follow-up lease Q&A
- Viewing preparation and rehearsal mode
- Market research panel (historical and synthetic trend context)

## Tech Stack

- Frontend: Next.js 16, React 19, Tailwind CSS v4, Framer Motion, Leaflet
- Backend: FastAPI, Pydantic v2, Uvicorn
- Data: Supabase/Postgres, Neon/Postgres, local fallback datasets
- AI providers (fallback chain): Ollama -> Anthropic -> Gemini -> deterministic fallback
- Scraping pipeline: Daft + student pipeline + synthetic market expansion

## Monorepo Layout

```text
.
├─ frontend/                  # Next.js app
│  ├─ src/app/                # Pages
│  ├─ src/components/         # Shared UI components
│  └─ .env.example
├─ backend/                   # FastAPI app
│  ├─ api/                    # REST endpoints
│  ├─ scrapers/               # Daft/student scrapers
│  ├─ services/               # enrichment + expansion logic
│  ├─ data/                   # mock/hotel/rtb/historical data
│  ├─ db/                     # Supabase/Neon clients
│  ├─ main.py                 # app entrypoint
│  ├─ requirements.txt
│  └─ .env.example
└─ README.md
```

## Features by Route (Frontend)

- `/` dashboard and primary entry
- `/search` persona-aware search + ranking explanations
- `/map` listing map with overlays
- `/research` market report + trend context
- `/listing` photo analysis panel
- `/apply` one-click AI application drafting
- `/lease` lease upload/review/Q&A
- `/student` student-specific listing flow
- `/rehearsal` negotiation rehearsal assistant
- `/demo` 6-minute demo flow page

## Backend API (Main Endpoints)

Base URL: `http://localhost:8000`

Core
- `GET /health`
- `GET /api/v1/rtb_baseline?location=...`

Listings & data
- `GET /api/v1/listings`
- `GET /api/v1/listings/{listing_id}`
- `POST /api/v1/scrape`
- `GET /api/v1/scrape_status`
- `GET /api/v1/market_dataset`
- `GET /api/v1/sources`
- `GET /api/v1/luas_stops`
- `POST /api/v1/listings/{listing_id}/community_qa`

Search
- `GET /api/v1/search?query=...&persona=professional|student|tourist`

AI endpoints
- `POST /api/v1/ai/analyze_photo`
- `POST /api/v1/ai/review_lease`
- `POST /api/v1/ai/lease_qa`
- `POST /api/v1/ai/market_research`
- `POST /api/v1/ai/rehearsal_chat`
- `GET /api/v1/stream_ai_response`
- `POST /api/v1/generate_application`
- `POST /api/v1/prepare_viewing`

Student
- `GET /api/v1/student/listings`
- `GET /api/v1/student/universities`
- `POST /api/v1/student/predict`
- `POST /api/v1/student/scrape`

## Quick Start (Local)

### 1) Prerequisites

- Python `3.11+` (3.12 recommended)
- Node.js `20+`
- npm `10+`
- (Optional) Ollama if you want local model inference

### 2) Clone and enter project

```bash
git clone <YOUR_REPO_URL>
cd <YOUR_REPO_FOLDER>
```

### 3) Backend setup

```bash
python3 -m venv backend/venv
source backend/venv/bin/activate
pip install --upgrade pip
pip install -r backend/requirements.txt
```

Create backend env file:

```bash
cp backend/.env.example backend/.env
```

Set values in `backend/.env`:

- `SUPABASE_URL`
- `SUPABASE_KEY`
- `DATABASE_URL` (Neon)
- Optional: `ANTHROPIC_API_KEY`
- Optional: `GEMINI_API_KEY`

Run backend:

```bash
uvicorn backend.main:app --reload --host 0.0.0.0 --port 8000
```

Health check:

```bash
curl http://localhost:8000/health
```

### 4) Frontend setup

Open a second terminal:

```bash
cd frontend
npm install
cp .env.example .env.local
```

Set values in `frontend/.env.local`:

- `NEXT_PUBLIC_BACKEND_URL=http://localhost:8000`
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`

Run frontend:

```bash
npm run dev
```

Open: `http://localhost:3000`

## Optional: Local AI with Ollama

Install Ollama and pull models:

```bash
ollama pull llama3.2
ollama pull llava
```

Start Ollama:

```bash
ollama serve
```

The backend will automatically use available providers in this order:
1. Ollama
2. Anthropic
3. Gemini
4. Rule-based fallback

## Persona Behavior (Current)

Search API now enforces persona-specific result types:

- `student` -> student accommodation inventory first
- `tourist` -> hotel inventory, ranked toward top-rated options
- `professional` -> apartment/studio inventory first

API response includes a top-line rationale (`persona_reason`) consumed by the search page.

## Data Notes

- App supports direct scraped rows plus synthetic expansion for hackathon-scale demos.
- Historical and quarterly synthetic rent fields are included for analysis views.
- `is_inferred` distinguishes modeled rows from directly scraped rows where applicable.

## Running a Demo (6-minute Flow)

Recommended route order:

1. `/` intro + problem framing
2. `/search` natural language query + AI ranking reasons
3. `/listing` photo analyzer wow moment
4. `/apply` one-click personalized draft
5. score breakdown on apply panel
6. `/lease` upload and clause risk detection

## Troubleshooting

Backend does not start
- Ensure virtualenv is activated
- Confirm `pip install -r backend/requirements.txt` completed
- Check port 8000 availability

Frontend cannot reach API
- Verify `NEXT_PUBLIC_BACKEND_URL`
- Confirm backend running at `http://localhost:8000`

AI responses are fallback/basic
- Configure `ANTHROPIC_API_KEY` or run Ollama locally

No live scrape data
- Network-restricted environments may fall back to cached/synthetic data
- Trigger refresh via `POST /api/v1/scrape`

## Security + Privacy

- Never commit `.env` files or private keys
- Use least-privilege database/API keys
- Lease analysis outputs are informational and not legal advice

## Deployment Notes

- Frontend can be deployed on Vercel
- Backend can run on Fly/Render/Railway or containerized infrastructure
- Set CORS + `NEXT_PUBLIC_BACKEND_URL` to your production API origin
- Store secrets in your deployment platform's secret manager

## License

Internal hackathon project unless you add your preferred license.
