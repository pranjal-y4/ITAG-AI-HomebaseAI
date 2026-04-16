"""
HomeBase AI — connection checker.
Run from the project root:  python check_connections.py

Checks:
  1. .env file exists and required vars are set
  2. Neon (psycopg2) connection
  3. Supabase connection + listings table count
  4. Anthropic API key (ping)
"""

import os
import sys

# Load .env before checking anything
try:
    from dotenv import load_dotenv
    load_dotenv("backend/.env")
except ImportError:
    print("  [warn] python-dotenv not installed — reading env vars directly")


def check(label: str, fn):
    try:
        msg = fn()
        print(f"  \033[32m✔\033[0m  {label}: {msg}")
        return True
    except Exception as exc:
        print(f"  \033[31m✘\033[0m  {label}: {exc}")
        return False


def check_neon():
    url = os.getenv("DATABASE_URL", "")
    if not url:
        raise RuntimeError("DATABASE_URL not set in backend/.env")
    import psycopg2
    conn = psycopg2.connect(dsn=url)
    with conn.cursor() as cur:
        cur.execute("SELECT version()")
        ver = cur.fetchone()[0]
    conn.close()
    return f"connected — {ver[:40]}..."


def check_supabase():
    url = os.getenv("SUPABASE_URL", "")
    key = os.getenv("SUPABASE_KEY", "")
    if not url or not key:
        raise RuntimeError("SUPABASE_URL or SUPABASE_KEY not set in backend/.env")
    from supabase import create_client
    sb = create_client(url, key)
    result = sb.table("listings").select("id", count="exact").execute()
    count = result.count if hasattr(result, "count") else len(result.data)
    return f"connected — {count} listing(s) in table"


def check_ollama():
    """Ollama is the primary AI — no key needed."""
    import urllib.request
    try:
        with urllib.request.urlopen("http://localhost:11434/api/tags", timeout=3) as r:
            import json
            data = json.loads(r.read())
        models = [m["name"] for m in data.get("models", [])]
        if not models:
            raise RuntimeError("Ollama is running but no models pulled yet — run: ollama pull llama3.2 && ollama pull llava")
        return f"running — models: {', '.join(models)}"
    except OSError:
        raise RuntimeError("Ollama not running — install: brew install ollama  then: ollama serve")


def check_env_file():
    path = "backend/.env"
    if not os.path.exists(path):
        raise RuntimeError(f"{path} does not exist — copy backend/.env.example and fill in values")
    return f"{path} found"


print("\n\033[1mHomeBase AI — connection check\033[0m\n")
results = [
    check(".env file",        check_env_file),
    check("Neon (psycopg2)", check_neon),
    check("Supabase",        check_supabase),
    check("Ollama (AI)",     check_ollama),   # primary AI — no key needed
]
print()

if all(results):
    print("\033[32m✔ All checks passed. Ready to run.\033[0m\n")
else:
    failed = results.count(False)
    print(f"\033[31m✘ {failed} check(s) failed. Fix the issues above before starting the app.\033[0m\n")
    sys.exit(1)
