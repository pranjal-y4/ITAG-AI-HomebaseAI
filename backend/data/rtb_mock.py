# Mock data for RTB (Residential Tenancies Board) Pricing Grounding
# In a real scenario, this would query a database or API of registered tenancies.

RTB_MOCK_DATA = {
    "Dublin 1": {"avg_rent_1_bed": 1600, "avg_rent_2_bed": 2100, "risk_level": "medium"},
    "Dublin 2": {"avg_rent_1_bed": 1800, "avg_rent_2_bed": 2500, "risk_level": "high"},
    "Cork City": {"avg_rent_1_bed": 1400, "avg_rent_2_bed": 1800, "risk_level": "low"},
    "Galway City": {"avg_rent_1_bed": 1300, "avg_rent_2_bed": 1750, "risk_level": "low"}
}

def get_rtb_baseline(location: str):
    """
    Returns the RTB baseline for a given area, used to ground LLM context during lease review or search.
    """
    return RTB_MOCK_DATA.get(location, {"avg_rent_1_bed": None, "avg_rent_2_bed": None, "risk_level": "unknown"})
