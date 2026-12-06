from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional


@dataclass(frozen=True)
class IndianCity:
    city: str
    state: str
    lat: float
    lon: float
    region: str
    climate_zone: str


INDIAN_CITIES: list[IndianCity] = [
    IndianCity("New Delhi", "Delhi", 28.6139, 77.2090, "North", "Semi-Arid"),
    IndianCity("Mumbai", "Maharashtra", 19.0760, 72.8777, "West", "Coastal Tropical"),
    IndianCity("Chennai", "Tamil Nadu", 13.0827, 80.2707, "South", "Coastal Tropical"),
    IndianCity("Bengaluru", "Karnataka", 12.9716, 77.5946, "South", "Plateau Moderate"),
    IndianCity("Kolkata", "West Bengal", 22.5726, 88.3639, "East", "Humid Subtropical"),
    IndianCity("Hyderabad", "Telangana", 17.3850, 78.4867, "South", "Semi-Arid Plateau"),
    IndianCity("Ahmedabad", "Gujarat", 23.0225, 72.5714, "West", "Arid / Semi-Arid"),
    IndianCity("Pune", "Maharashtra", 18.5204, 73.8567, "West", "Deccan Plateau"),
    IndianCity("Jaipur", "Rajasthan", 26.9124, 75.7873, "North", "Arid"),
    IndianCity("Jodhpur", "Rajasthan", 26.2389, 73.0243, "North", "Arid Desert"),
    IndianCity("Jaisalmer", "Rajasthan", 26.9157, 70.9083, "North", "Arid Desert"),
    IndianCity("Lucknow", "Uttar Pradesh", 26.8467, 80.9462, "North", "Indo-Gangetic Plain"),
    IndianCity("Varanasi", "Uttar Pradesh", 25.3176, 82.9739, "North", "Indo-Gangetic Plain"),
    IndianCity("Patna", "Bihar", 25.5941, 85.1376, "East", "Indo-Gangetic Plain"),
    IndianCity("Bhopal", "Madhya Pradesh", 23.2599, 77.4126, "Central", "Subtropical"),
    IndianCity("Bhubaneswar", "Odisha", 20.2961, 85.8245, "East", "Coastal Cyclone Belt"),
    IndianCity("Puri", "Odisha", 19.8135, 85.8312, "East", "Coastal Cyclone Belt"),
    IndianCity("Guwahati", "Assam", 26.1445, 91.7362, "Northeast", "Sub-Himalayan Monsoon"),
    IndianCity("Cherrapunji", "Meghalaya", 25.2702, 91.7323, "Northeast", "High Rainfall"),
    IndianCity("Thiruvananthapuram", "Kerala", 8.5241, 76.9366, "South", "Coastal Monsoon"),
    IndianCity("Kochi", "Kerala", 9.9312, 76.2673, "South", "Coastal Monsoon"),
    IndianCity("Srinagar", "Jammu and Kashmir", 34.0837, 74.7973, "North", "Himalayan"),
    IndianCity("Leh", "Ladakh", 34.1526, 77.5771, "North", "High Altitude Cold Desert"),
    IndianCity("Shimla", "Himachal Pradesh", 31.1048, 77.1734, "North", "Himalayan"),
    IndianCity("Dehradun", "Uttarakhand", 30.3165, 78.0322, "North", "Foothills"),
    IndianCity("Chandigarh", "Chandigarh", 30.7333, 76.7794, "North", "Indo-Gangetic Plain"),
    IndianCity("Amritsar", "Punjab", 31.6340, 74.8723, "North", "Alluvial Plain"),
    IndianCity("Visakhapatnam", "Andhra Pradesh", 17.6868, 83.2185, "South", "Coastal Cyclone Belt"),
    IndianCity("Nagpur", "Maharashtra", 21.1458, 79.0882, "Central", "Dry Subtropical"),
    IndianCity("Surat", "Gujarat", 21.1702, 72.8311, "West", "Coastal"),
    IndianCity("Ranchi", "Jharkhand", 23.3441, 85.3096, "East", "Plateau"),
    IndianCity("Raipur", "Chhattisgarh", 21.2514, 81.6296, "Central", "Subtropical"),
    IndianCity("Panaji", "Goa", 15.4909, 73.8278, "West", "Coastal Monsoon"),
]

CITY_BY_NAME: dict[str, IndianCity] = {c.city.lower(): c for c in INDIAN_CITIES}
CITY_ALIASES: dict[str, str] = {
    "delhi": "New Delhi",
    "ncr": "New Delhi",
    "gurugram": "New Delhi",
    "noida": "New Delhi",
    "bombay": "Mumbai",
    "madras": "Chennai",
    "bangalore": "Bengaluru",
    "calcutta": "Kolkata",
    "vizag": "Visakhapatnam",
    "trivandrum": "Thiruvananthapuram",
    "cochin": "Kochi",
    "sohra": "Cherrapunji",
}


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def find_nearest_city(lat: float, lon: float) -> IndianCity:
    return min(INDIAN_CITIES, key=lambda c: haversine_km(lat, lon, c.lat, c.lon))


def resolve_location(
    text: str = "",
    city: Optional[str] = None,
    state: Optional[str] = None,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
) -> IndianCity:
    if city:
        key = city.strip().lower()
        if key in CITY_BY_NAME:
            return CITY_BY_NAME[key]
        if key in CITY_ALIASES:
            return CITY_BY_NAME[CITY_ALIASES[key].lower()]
        for c in INDIAN_CITIES:
            if key in c.city.lower():
                return c

    if lat is not None and lon is not None:
        return find_nearest_city(lat, lon)

    lowered = text.lower()
    for alias, target in CITY_ALIASES.items():
        if alias in lowered:
            return CITY_BY_NAME[target.lower()]
    for c in INDIAN_CITIES:
        if c.city.lower() in lowered:
            return c
    if state:
        s_low = state.strip().lower()
        for c in INDIAN_CITIES:
            if s_low in c.state.lower():
                return c
    for c in INDIAN_CITIES:
        if c.state.lower() in lowered:
            return c

    return CITY_BY_NAME["new delhi"]


def get_states_and_cities() -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = {}
    for c in INDIAN_CITIES:
        grouped.setdefault(c.state, []).append(
            {
                "city": c.city,
                "state": c.state,
                "lat": c.lat,
                "lon": c.lon,
                "region": c.region,
                "climate_zone": c.climate_zone,
            }
        )
    return dict(sorted(grouped.items(), key=lambda kv: kv[0]))
