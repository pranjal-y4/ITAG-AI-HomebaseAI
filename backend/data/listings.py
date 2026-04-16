from typing import List, Dict

MOCK_LISTINGS: List[Dict] = [
    {
        "id": "dublin-2-2bed",
        "title": "Sunny 2-bed near St. Stephen's Green",
        "description": "Large second-floor apartment with a modern kitchen, high ceilings, quiet street, and great natural light. Close to Luas and cafes.",
        "price": 1850,
        "bedrooms": 2,
        "bathrooms": 1,
        "location": "Dublin 2",
        "floor": 2,
        "distance_to_city_centre": "1.0 km",
        "type": "Apartment",
        "duration": "Long-term",
        "posted": "2026-04-13",
        "days_on_market": 3,
        "features": ["pet friendly", "quiet street", "near luas", "high ceilings", "good wifi"],
        "image": "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=1200&q=80"
    },
    {
        "id": "dublin-1-1bed",
        "title": "Cozy 1-bed city centre studio",
        "description": "Compact and bright studio apartment, ideal for a single professional. Handy to bus routes, city centre amenities, and has a modern bathroom.",
        "price": 1600,
        "bedrooms": 1,
        "bathrooms": 1,
        "location": "Dublin 1",
        "floor": 0,
        "distance_to_city_centre": "0.3 km",
        "type": "Studio",
        "duration": "Long-term",
        "posted": "2026-04-10",
        "days_on_market": 6,
        "features": ["city centre", "close to transport", "modern bathroom", "budget friendly"],
        "image": "https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80"
    },
    {
        "id": "rathmines-3bed",
        "title": "Spacious 3-bed townhouse in Rathmines",
        "description": "Family-friendly terraced house with garden, large living room, separate dining area, and easy access to schools and parks.",
        "price": 2200,
        "bedrooms": 3,
        "bathrooms": 2,
        "location": "Rathmines",
        "floor": 1,
        "distance_to_city_centre": "3.8 km",
        "type": "House",
        "duration": "Long-term",
        "posted": "2026-04-12",
        "days_on_market": 4,
        "features": ["garden", "family friendly", "school nearby", "quiet street", "spacious"],
        "image": "https://images.unsplash.com/photo-1519974719765-e6559eac2575?auto=format&fit=crop&w=1200&q=80"
    },
    {
        "id": "corkcity-2bed",
        "title": "Bright 2-bed apartment near UCC",
        "description": "Modern 2 bedroom apartment with open-plan living, excellent natural light and short walk to transport and nightlife.",
        "price": 1500,
        "bedrooms": 2,
        "bathrooms": 1,
        "location": "Cork City",
        "floor": 1,
        "distance_to_city_centre": "1.5 km",
        "type": "Apartment",
        "duration": "Long-term",
        "posted": "2026-04-09",
        "days_on_market": 8,
        "features": ["near university", "modern kitchen", "good transport", "bright"],
        "image": "https://images.unsplash.com/photo-1484154218962-a197022b5858?auto=format&fit=crop&w=1200&q=80"
    },
    {
        "id": "galway-1bed",
        "title": "Quiet 1-bed retreat in Galway",
        "description": "One-bedroom apartment with a calm courtyard view, ideal for remote work and easy access to local shops.",
        "price": 1300,
        "bedrooms": 1,
        "bathrooms": 1,
        "location": "Galway City",
        "floor": 2,
        "distance_to_city_centre": "0.8 km",
        "type": "Apartment",
        "duration": "Long-term",
        "posted": "2026-04-15",
        "days_on_market": 1,
        "features": ["quiet street", "courtyard view", "remote work friendly", "good light"],
        "image": "https://images.unsplash.com/photo-1494526585095-c41746248156?auto=format&fit=crop&w=1200&q=80"
    }
]


def get_all_listings() -> List[Dict]:
    return MOCK_LISTINGS


def get_listing_by_id(listing_id: str) -> Dict | None:
    for listing in MOCK_LISTINGS:
        if listing["id"] == listing_id:
            return listing
    return None
