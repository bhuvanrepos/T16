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
    is_state_primary: bool = True
    station_role: str = "Weather & Rescue Response Hub"


# Covers all 28 Indian States + 8 Union Territories (36 total) with multiple stations per large state
INDIAN_CITIES: list[IndianCity] = [
    # Andhra Pradesh (3)
    IndianCity("Visakhapatnam", "Andhra Pradesh", 17.6868, 83.2185, "South", "Coastal Cyclone Belt", True),
    IndianCity("Vijayawada", "Andhra Pradesh", 16.5062, 80.6480, "South", "Coastal Delta", False),
    IndianCity("Tirupati", "Andhra Pradesh", 13.6288, 79.4192, "South", "Southern Rayalaseema", False),
    # Arunachal Pradesh (2)
    IndianCity("Itanagar", "Arunachal Pradesh", 27.0844, 93.6053, "Northeast", "Sub-Himalayan", True),
    IndianCity("Tawang", "Arunachal Pradesh", 27.5861, 91.8594, "Northeast", "Eastern Himalayan", False),
    # Assam (3)
    IndianCity("Guwahati", "Assam", 26.1445, 91.7362, "Northeast", "Sub-Himalayan Monsoon", True),
    IndianCity("Dibrugarh", "Assam", 27.4728, 94.9120, "Northeast", "Upper Brahmaputra", False),
    IndianCity("Silchar", "Assam", 24.8333, 92.7789, "Northeast", "Barak Valley", False),
    # Bihar (3)
    IndianCity("Patna", "Bihar", 25.5941, 85.1376, "East", "Indo-Gangetic Plain", True),
    IndianCity("Gaya", "Bihar", 24.7914, 85.0002, "East", "Southern Bihar Plain", False),
    IndianCity("Bhagalpur", "Bihar", 25.2425, 86.9842, "East", "Eastern Gangetic", False),
    # Chhattisgarh (2)
    IndianCity("Raipur", "Chhattisgarh", 21.2514, 81.6296, "Central", "Subtropical", True),
    IndianCity("Bilaspur", "Chhattisgarh", 22.0797, 82.1409, "Central", "Central Plains", False),
    # Goa (1)
    IndianCity("Panaji", "Goa", 15.4909, 73.8278, "West", "Coastal Monsoon", True),
    # Gujarat (5)
    IndianCity("Ahmedabad", "Gujarat", 23.0225, 72.5714, "West", "Arid / Semi-Arid", True),
    IndianCity("Surat", "Gujarat", 21.1702, 72.8311, "West", "South Coastal", False),
    IndianCity("Vadodara", "Gujarat", 22.3072, 73.1812, "West", "Central Plains", False),
    IndianCity("Rajkot", "Gujarat", 22.3039, 70.8022, "West", "Saurashtra Semi-Arid", False),
    IndianCity("Bhuj", "Gujarat", 23.2420, 69.6669, "West", "Kutch Arid Coast", False),
    # Haryana (2)
    IndianCity("Gurugram", "Haryana", 28.4595, 77.0266, "North", "Indo-Gangetic Plain", True),
    IndianCity("Hisar", "Haryana", 29.1492, 75.7217, "North", "Semi-Arid Plains", False),
    # Himachal Pradesh (2)
    IndianCity("Shimla", "Himachal Pradesh", 31.1048, 77.1734, "North", "Himalayan", True),
    IndianCity("Dharamshala", "Himachal Pradesh", 32.2190, 76.3234, "North", "Dhauladhar Foothills", False),
    # Jharkhand (2)
    IndianCity("Ranchi", "Jharkhand", 23.3441, 85.3096, "East", "Plateau", True),
    IndianCity("Jamshedpur", "Jharkhand", 22.8046, 86.2029, "East", "Subarnarekha Basin", False),
    # Karnataka (3)
    IndianCity("Bengaluru", "Karnataka", 12.9716, 77.5946, "South", "Plateau Moderate", True),
    IndianCity("Mangaluru", "Karnataka", 12.9141, 74.8560, "South", "Coastal Monsoon", False),
    IndianCity("Hubballi", "Karnataka", 15.3647, 75.1240, "South", "North Interior Plateau", False),
    # Kerala (3)
    IndianCity("Kochi", "Kerala", 9.9312, 76.2673, "South", "Coastal Monsoon", True),
    IndianCity("Thiruvananthapuram", "Kerala", 8.5241, 76.9366, "South", "Coastal Monsoon", False),
    IndianCity("Kozhikode", "Kerala", 11.2588, 75.7804, "South", "Malabar Coast", False),
    # Madhya Pradesh (3)
    IndianCity("Bhopal", "Madhya Pradesh", 23.2599, 77.4126, "Central", "Subtropical", True),
    IndianCity("Indore", "Madhya Pradesh", 22.7196, 75.8577, "Central", "Malwa Plateau", False),
    IndianCity("Jabalpur", "Madhya Pradesh", 23.1815, 79.9864, "Central", "Narmada Valley", False),
    # Maharashtra (4)
    IndianCity("Mumbai", "Maharashtra", 19.0760, 72.8777, "West", "Coastal Tropical", True),
    IndianCity("Pune", "Maharashtra", 18.5204, 73.8567, "West", "Deccan Plateau", False),
    IndianCity("Nagpur", "Maharashtra", 21.1458, 79.0882, "Central", "Vidarbha Subtropical", False),
    IndianCity("Nashik", "Maharashtra", 19.9975, 73.7898, "West", "Western Ghats", False),
    # Manipur (1)
    IndianCity("Imphal", "Manipur", 24.8170, 93.9368, "Northeast", "Sub-Himalayan Valley", True),
    # Meghalaya (2)
    IndianCity("Shillong", "Meghalaya", 25.5788, 91.8933, "Northeast", "Highland Monsoon", True),
    IndianCity("Cherrapunji", "Meghalaya", 25.2702, 91.7323, "Northeast", "High Rainfall", False),
    # Mizoram (1)
    IndianCity("Aizawl", "Mizoram", 23.7271, 92.7176, "Northeast", "Subtropical Hills", True),
    # Nagaland (1)
    IndianCity("Kohima", "Nagaland", 25.6751, 94.1086, "Northeast", "Mountainous", True),
    # Odisha (3)
    IndianCity("Bhubaneswar", "Odisha", 20.2961, 85.8245, "East", "Coastal Cyclone Belt", True),
    IndianCity("Puri", "Odisha", 19.8135, 85.8312, "East", "Coastal Cyclone Belt", False),
    IndianCity("Sambalpur", "Odisha", 21.4669, 83.9812, "East", "Mahanadi Basin", False),
    # Punjab (2)
    IndianCity("Amritsar", "Punjab", 31.6340, 74.8723, "North", "Alluvial Plain", True),
    IndianCity("Ludhiana", "Punjab", 30.9010, 75.8573, "North", "Central Punjab Plain", False),
    # Rajasthan (4)
    IndianCity("Jaipur", "Rajasthan", 26.9124, 75.7873, "North", "Arid", True),
    IndianCity("Jodhpur", "Rajasthan", 26.2389, 73.0243, "North", "Arid Desert", False),
    IndianCity("Jaisalmer", "Rajasthan", 26.9157, 70.9083, "North", "Arid Desert", False),
    IndianCity("Udaipur", "Rajasthan", 24.5854, 73.7125, "North", "Aravalli Hills", False),
    # Sikkim (1)
    IndianCity("Gangtok", "Sikkim", 27.3389, 88.6065, "Northeast", "Eastern Himalayan", True),
    # Tamil Nadu (3)
    IndianCity("Chennai", "Tamil Nadu", 13.0827, 80.2707, "South", "Coastal Tropical", True),
    IndianCity("Madurai", "Tamil Nadu", 9.9252, 78.1198, "South", "Southern Plains", False),
    IndianCity("Coimbatore", "Tamil Nadu", 11.0168, 76.9558, "South", "Western Ghats Foothills", False),
    # Telangana (2)
    IndianCity("Hyderabad", "Telangana", 17.3850, 78.4867, "South", "Semi-Arid Plateau", True),
    IndianCity("Warangal", "Telangana", 17.9689, 79.5941, "South", "Deccan Plateau", False),
    # Tripura (1)
    IndianCity("Agartala", "Tripura", 23.8315, 91.2868, "Northeast", "Humid Subtropical", True),
    # Uttar Pradesh (4)
    IndianCity("Lucknow", "Uttar Pradesh", 26.8467, 80.9462, "North", "Indo-Gangetic Plain", True),
    IndianCity("Varanasi", "Uttar Pradesh", 25.3176, 82.9739, "North", "Eastern Gangetic Plain", False),
    IndianCity("Agra", "Uttar Pradesh", 27.1767, 78.0081, "North", "Yamuna Plain", False),
    IndianCity("Kanpur", "Uttar Pradesh", 26.4499, 80.3319, "North", "Central Gangetic Plain", False),
    # Uttarakhand (2)
    IndianCity("Dehradun", "Uttarakhand", 30.3165, 78.0322, "North", "Himalayan Foothills", True),
    IndianCity("Nainital", "Uttarakhand", 29.3919, 79.4542, "North", "Kumaon Himalayas", False),
    # West Bengal (3)
    IndianCity("Kolkata", "West Bengal", 22.5726, 88.3639, "East", "Humid Subtropical", True),
    IndianCity("Siliguri", "West Bengal", 26.7271, 88.3953, "East", "Sub-Himalayan Dooars", False),
    IndianCity("Digha", "West Bengal", 21.6266, 87.5074, "East", "Coastal Cyclone Belt", False),
    # 8 Union Territories
    IndianCity("Port Blair", "Andaman and Nicobar Islands", 11.6234, 92.7265, "Islands", "Tropical Marine", True),
    IndianCity("Chandigarh", "Chandigarh", 30.7333, 76.7794, "North", "Indo-Gangetic Plain", True),
    IndianCity("Daman", "Dadra and Nagar Haveli and Daman and Diu", 20.3974, 72.8328, "West", "Coastal Tropical", True),
    IndianCity("Silvassa", "Dadra and Nagar Haveli and Daman and Diu", 20.2763, 73.0083, "West", "Coastal Foothills", False),
    IndianCity("New Delhi", "Delhi", 28.6139, 77.2090, "North", "Semi-Arid", True),
    IndianCity("Srinagar", "Jammu and Kashmir", 34.0837, 74.7973, "North", "Himalayan", True),
    IndianCity("Jammu", "Jammu and Kashmir", 32.7266, 74.8570, "North", "Shivalik Foothills", False),
    IndianCity("Leh", "Ladakh", 34.1526, 77.5771, "North", "High Altitude Cold Desert", True),
    IndianCity("Kargil", "Ladakh", 34.5539, 76.1349, "North", "High Altitude Himalayan", False),
    IndianCity("Kavaratti", "Lakshadweep", 10.5669, 72.6420, "Islands", "Tropical Marine", True),
    IndianCity("Puducherry", "Puducherry", 11.9416, 79.8083, "South", "Coastal Tropical", True),
]

PRIMARY_STATE_CITIES: list[IndianCity] = [c for c in INDIAN_CITIES if c.is_state_primary]
CITY_BY_NAME: dict[str, IndianCity] = {c.city.lower(): c for c in INDIAN_CITIES}
CITY_ALIASES: dict[str, str] = {
    "delhi": "New Delhi",
    "ncr": "New Delhi",
    "noida": "New Delhi",
    "bombay": "Mumbai",
    "madras": "Chennai",
    "bangalore": "Bengaluru",
    "calcutta": "Kolkata",
    "vizag": "Visakhapatnam",
    "trivandrum": "Thiruvananthapuram",
    "cochin": "Kochi",
    "sohra": "Cherrapunji",
    "pondicherry": "Puducherry",
    "gurgaon": "Gurugram",
    "baroda": "Vadodara",
    "mangalore": "Mangaluru",
    "hubli": "Hubballi",
    "calicut": "Kozhikode",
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
                "is_state_primary": c.is_state_primary,
                "station_role": c.station_role,
            }
        )
    return dict(sorted(grouped.items(), key=lambda kv: kv[0]))
