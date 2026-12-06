from __future__ import annotations

import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np
from rapidfuzz import fuzz
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import Pipeline

from backend.config import EVENT_CATEGORIES, MODELS_DIR, SOURCE_TRUST_BASE
from backend.geo_india import IndianCity, haversine_km

MODEL_BUNDLE_PATH = MODELS_DIR / "weather_ml_bundle.joblib"
MODEL_VERSION = "2026.12-tfidf-lr-v1"

# Curated India meteorological training corpus across all 7 required categories
CATEGORY_TRAINING_SAMPLES: list[tuple[str, str]] = [
    # Rainfall
    ("Heavy monsoon rainfall lashes Mumbai suburbs overnight with 115mm precipitation recorded #IMD", "Rainfall"),
    ("IMD issues yellow alert for continuous moderate to heavy rain across coastal Kerala #IMD #Monsoon", "Rainfall"),
    ("Incessant downpour in Guwahati and Shillong triggers steady showers through morning #Rainfall", "Rainfall"),
    ("Light to moderate drizzle and overcast skies expected over Bengaluru today #IMD #BengaluruRains", "Rainfall"),
    ("Very heavy rainfall 140mm measured at Colaba observatory in past 24 hours #IMD #MumbaiRains", "Rainfall"),
    ("Northeast monsoon brings widespread rain spells across Chennai and Puducherry coast #IMD", "Rainfall"),
    ("Southwest monsoon advances over Konkan and Goa with persistent showers #RainAlert", "Rainfall"),
    ("Widespread rainfall activity over coastal Karnataka and Udupi district #IMD", "Rainfall"),
    ("Afternoon rain showers bring relief in Pune city with 38mm rainfall recorded", "Rainfall"),
    ("Cloudy skies and intermittent heavy rain in Thiruvananthapuram since dawn #KeralaRains", "Rainfall"),
    ("Wet spell continues in Kolkata with 64mm rain measured at Alipore station #IMD", "Rainfall"),
    ("Orographic rainfall intensifies in Cherrapunji exceeding 220mm in 12 hours #Meghalaya", "Rainfall"),
    ("IMD forecasts isolated heavy rainfall over sub-Himalayan West Bengal and Sikkim #IMD", "Rainfall"),
    ("Steady monsoon showers soak Hyderabad and adjoining Telangana districts #HyderabadRains", "Rainfall"),
    ("Pre-monsoon showers dampen Surat and Valsad coastal talukas overnight #Rain", "Rainfall"),
    ("Sudden downpour drenches Panaji roads during evening rush hour #GoaWeather", "Rainfall"),
    # Thunderstorms
    ("Severe thunderstorm with frequent cloud-to-ground lightning hits Patna and Gaya #IMD #Lightning", "Thunderstorms"),
    ("Kalbaisakhi norwester thunderstorm with hail and thunderclaps strikes Kolkata #IMD #Storm", "Thunderstorms"),
    ("Squally thunderstorm activity with lightning bolts observed near Ranchi #Thunderstorm", "Thunderstorms"),
    ("IMD orange alert for thunderstorms accompanied by lightning and hailstorm over Madhya Pradesh #IMD", "Thunderstorms"),
    ("Violent electrical storm with thunder and lightning illuminates Hyderabad skyline #Thunderstorm", "Thunderstorms"),
    ("Hailstorm and thundersquall lash Shimla and Solan hills damaging orchards #IMD", "Thunderstorms"),
    ("Convective thunderstorm cells developing rapidly over Varanasi and Prayagraj #LightningAlert", "Thunderstorms"),
    ("Loud thunderclaps and intense lightning strikes reported across Bhubaneswar evening #IMD", "Thunderstorms"),
    ("Pre-monsoon thundershower with lightning warning issued for Bengaluru urban #Thunderstorm", "Thunderstorms"),
    ("Severe thunder squall accompanied by lightning hits Nagpur and Vidarbha belt #IMD", "Thunderstorms"),
    ("Sudden lightning storm and hail reported over Dehradun valley #UttarakhandWeather", "Thunderstorms"),
    ("Intense convective thunderclouds bring lightning and gusty thundersquall to Raipur #IMD", "Thunderstorms"),
    ("Multi-cell thunderstorm system crossing Lucknow with continuous lightning flashes #Thunderstorm", "Thunderstorms"),
    ("Evening thundershowers with sharp lightning warning for Pune and Satara #IMD", "Thunderstorms"),
    ("Dangerous lightning activity during thunderstorm in rural Bihar districts #Lightning", "Thunderstorms"),
    ("Hailstorm and thunder rumble across Chandigarh tricity area #IMD #Thunderstorm", "Thunderstorms"),
    # Flooding
    ("Severe waterlogging and urban flooding submerge low-lying roads in Sion and Hindmata Mumbai #Flooding", "Flooding"),
    ("Brahmaputra river crosses danger mark triggering flash floods in Assam villages #FloodAlert #IMD", "Flooding"),
    ("Heavy waterlogging and submerged underpasses halt traffic across Chennai Velachery #ChennaiFloods", "Flooding"),
    ("Flash flood warning issued after cloudburst in Uttarakhand hills swells Alaknanda #Flooding", "Flooding"),
    ("Kosi and Gandak rivers overflow inundating low-lying embankments in north Bihar #Flood", "Flooding"),
    ("Knee-deep floodwater enters ground-floor shops in Guwahati Anil Nagar after overflow #Flooding", "Flooding"),
    ("NDRF teams deployed as Mithi river swells causing localized flooding in Kurla #MumbaiFloods", "Flooding"),
    ("Dam sluice gates opened in Kerala causing riverine flooding in low-lying Kochi wards #FloodAlert", "Flooding"),
    ("Severe street inundation and drainage overflow submerge vehicles in Gurugram #Waterlogging", "Flooding"),
    ("Coastal storm surge and tidal flooding inundate low-lying hamlets near Puri #OdishaFloods", "Flooding"),
    ("Cloudburst triggers muddy flash floods sweeping parked vehicles in Himachal #FlashFlood", "Flooding"),
    ("Inundation across low-lying agricultural fields after embankment breach in Patna #Flooding", "Flooding"),
    ("Submerged railway tracks and waist-deep waterlogging disrupt suburban rail #MumbaiFlooding", "Flooding"),
    ("Overflowing stormwater drains flood residential colonies in Bengaluru Bellandur #Floods", "Flooding"),
    ("Floodwater rises inside low-lying settlements along Yamuna floodplains Delhi #FloodAlert", "Flooding"),
    ("River surge inundates coastal delta villages in Andhra Pradesh #Flooding #IMD", "Flooding"),
    # Heatwaves
    ("Severe heatwave grips Delhi NCR as Safdarjung touches 46.2C maximum temperature #IMD #Heatwave", "Heatwaves"),
    ("IMD issues red alert for extreme heatwave conditions across Rajasthan and Vidarbha #IMD #Loo", "Heatwaves"),
    ("Scorching loo winds push Churu and Jaisalmer mercury past 48 degrees Celsius #Heatwave", "Heatwaves"),
    ("Hot and humid thermal discomfort persists in Ahmedabad as daytime temp hits 45C #HeatAlert", "Heatwaves"),
    ("Warm night and severe heatwave wave advisory issued for Nagpur and Akola #IMD #Heatwave", "Heatwaves"),
    ("Extreme heat stress across Uttar Pradesh plains with Lucknow recording 44.8C #Heatwave", "Heatwaves"),
    ("Blistering afternoon temperatures cross 46C in Jodhpur triggering heatstroke advisory #Loo", "Heatwaves"),
    ("Prolonged dry heatwave spell continues over Jaipur and Bikaner divisions #IMD", "Heatwaves"),
    ("Mercury surges to 44.5C in Bhopal under intense solar radiation #HeatwaveAlert", "Heatwaves"),
    ("Scorching summer heatwave forces midday outdoor work restrictions in Surat #HeatStress", "Heatwaves"),
    ("Peak daytime temperature exceeds 45.6C in Varanasi with hot loo winds #IMD #Heatwave", "Heatwaves"),
    ("Heatwave conditions likely in isolated pockets of Odisha interior districts #IMD", "Heatwaves"),
    ("Thermal index breaches danger mark in Hyderabad at 43.4C dry heat #Heatwave", "Heatwaves"),
    ("Unrelenting heat dome keeps Amritsar above 45C for fourth consecutive day #Heatwave", "Heatwaves"),
    ("Red heatwave warning issued for Delhi Mungeshpur and Najafgarh stations #IMD", "Heatwaves"),
    ("Sweltering afternoon heat at 44C prompts hydration shelters in Patna #Heatwave", "Heatwaves"),
    # Fog
    ("Dense to very dense fog reduces visibility below 30 meters at IGI Airport Delhi #IMD #FogAlert", "Fog"),
    ("Zero visibility due to thick winter fog delays trains across Amritsar and Ludhiana #Fog", "Fog"),
    ("Shallow to dense morning fog blankets Lucknow and Agra expressway corridor #IMD #DenseFog", "Fog"),
    ("Thick radiation fog shrouds Chandigarh and Ambala highways forcing slow traffic #FogAlert", "Fog"),
    ("Visibility drops under 50m in Srinagar valley amid freezing morning mist and fog #IMD", "Fog"),
    ("Dense fog layer covers Indo-Gangetic plains from Punjab to Bihar at 6 AM #Fog", "Fog"),
    ("Flight operations switch to CAT-III due to dense winter fog in New Delhi #DelhiFog #IMD", "Fog"),
    ("Heavy mist and thick morning fog engulf Patna airport lowering runway visibility #FogAlert", "Fog"),
    ("Poor visibility under 80m reported across Varanasi and Kanpur in early morning fog #IMD", "Fog"),
    ("Freezing fog blankets Leh and Ladakh valleys during early dawn hours #Fog", "Fog"),
    ("Dense valley fog obscures mountain roads near Shimla and Dehradun #FogWarning", "Fog"),
    ("Smog and dense winter fog combine over Delhi NCR reducing visibility to 40m #IMD #Fog", "Fog"),
    ("Early morning dense fog disrupts rail schedules along Prayagraj route #FogAlert", "Fog"),
    ("Thick coastal mist and morning fog cover Visakhapatnam valley pockets #Fog", "Fog"),
    ("Visibility falls below 25 meters in Bathinda and Amritsar under dense fog #IMD", "Fog"),
    ("Morning fog advisory issued for northern plains highways until 10 AM #Fog", "Fog"),
    # Dust Storms
    ("Violent dust storm andhi hits Jaipur and Bikaner turning afternoon skies orange #DustStorm #IMD", "Dust Storms"),
    ("Thick dusty haze and blowing sand reduce visibility across Jaisalmer and Barmer #DustStorm", "Dust Storms"),
    ("Sudden evening dust storm sweeps through Delhi NCR uprooting trees and hoardings #Andhi #IMD", "Dust Storms"),
    ("Severe dust storm with suspended sand particles engulfs Jodhpur desert belt #DustAlert", "Dust Storms"),
    ("Dry dust-raising winds whip across western Rajasthan and Haryana border #DustStorm", "Dust Storms"),
    ("Blinding sandstorm and dust haze hit Ahmedabad and Kutch plains #IMD #DustStorm", "Dust Storms"),
    ("Thick dust plume travels from Thar desert into Amritsar and Chandigarh #DustStorm", "Dust Storms"),
    ("Sudden convective dust storm andhi darkens skies over Lucknow and Kanpur #DustStorm #IMD", "Dust Storms"),
    ("Dust-laden winds reduce air clarity below 200m across Kota and Ajmer #DustStorm", "Dust Storms"),
    ("Choking dust storm hits Gurugram and Faridabad ahead of evening pressure trough #Andhi", "Dust Storms"),
    ("Blowing dust and desert sand gusts sweep across Jaisalmer highway #IMD #DustStorm", "Dust Storms"),
    ("Pre-monsoon dust storm raises particulate levels sharply in Nagpur and Akola #DustAlert", "Dust Storms"),
    ("Orange sky reported as fierce dust storm strikes Jodhpur and Nagaur #DustStorm", "Dust Storms"),
    ("Dust storm sweeps across western Uttar Pradesh plains causing power outages #Andhi #IMD", "Dust Storms"),
    ("Suspended desert dust haze blankets Jaipur urban area since afternoon #DustStorm", "Dust Storms"),
    ("Fierce dust storm whips across Suratgarh and Bikaner districts #IMD #DustStorm", "Dust Storms"),
    # Strong Winds
    ("Cyclonic gale-force strong winds at 85 km/h lash Puri and Bhubaneswar coast #IMD #StrongWinds", "Strong Winds"),
    ("High-velocity coastal gusts exceeding 75 km/h uproot trees in Visakhapatnam #WindAlert #IMD", "Strong Winds"),
    ("Squally strong winds reaching 65 km/h sweep across Mumbai Marine Drive shoreline #StrongWinds", "Strong Winds"),
    ("IMD issues marine wind warning for fishermen as gusts hit 70 km/h off Chennai coast #IMD", "Strong Winds"),
    ("Fierce mountain winds and strong gusts rattle rooftops across Shimla ridge #HighWinds", "Strong Winds"),
    ("Sustained strong surface winds at 55 km/h whip across coastal Gujarat and Veraval #WindWarning", "Strong Winds"),
    ("Cyclone landfall brings damaging 95 km/h gale winds over Odisha coastline #IMD #GaleWinds", "Strong Winds"),
    ("Strong gusty crosswinds at 60 km/h affect Kochi port and backwater ferries #StrongWinds", "Strong Winds"),
    ("High-speed winds snap power lines across coastal Andhra and Kakinada #WindAlert #IMD", "Strong Winds"),
    ("Strong sea breeze gusts at 58 km/h surge along Panaji and Konkan beaches #StrongWinds", "Strong Winds"),
    ("Dangerous wind shear and 68 km/h surface gusts reported near Kolkata airport #IMD", "Strong Winds"),
    ("Howling winds of 62 km/h sweep across Leh mountain passes #HighWinds", "Strong Winds"),
    ("Strong coastal winds churn rough waves off Thiruvananthapuram shore #WindWarning #IMD", "Strong Winds"),
    ("Damaging wind gusts topple billboards in Pune high-rise corridor #StrongWinds", "Strong Winds"),
    ("Persistent 52 km/h northwesterly winds sweep across Chandigarh plains #WindAlert", "Strong Winds"),
    ("Gale force winds up to 80 km/h batter Digha and Sundarbans delta #IMD #StrongWinds", "Strong Winds"),
]

# Training corpus for Misinformation / Fake Report Risk Classifier: (text, is_fake)
MISINFO_TRAINING_SAMPLES: list[tuple[str, int]] = [
    # Authentic meteorological / citizen observations (0)
    ("IMD issues orange alert for heavy rainfall in Mumbai over next 24 hours #IMD #MumbaiRains", 0),
    ("Waterlogging reported near Sion railway station after 85mm morning rain #Mumbai", 0),
    ("Dense fog reduces visibility to 40m on Yamuna Expressway early morning #IMD #Fog", 0),
    ("Temperature touched 45.6C in Jaipur today, hot loo winds blowing #Heatwave", 0),
    ("Thunderstorm and lightning observed over Patna around 6:30 PM #IMD", 0),
    ("Strong coastal gusts around 65 km/h hitting Puri beach ahead of depression #Odisha", 0),
    ("Dust storm swept through Jodhpur this afternoon reducing visibility #Andhi", 0),
    ("Moderate rain showers started in Bengaluru Indiranagar, traffic moving slowly", 0),
    ("River water level rising steadily near Guwahati ferry ghat after overnight rain", 0),
    ("Clear sunny skies turned cloudy with thunderclaps in Hyderabad #WeatherUpdate", 0),
    ("Open-Meteo station observed 41.2C and 18% humidity in Ahmedabad", 0),
    ("Hailstorm damaged mango crops near Shimla outskirts this afternoon #IMD", 0),
    ("High winds uprooted a tree near Visakhapatnam beach road, civic team clearing", 0),
    ("Thick fog delayed three morning trains at Amritsar junction #FogAlert", 0),
    # Fake / misleading / hoax / clickbait reports (1)
    ("BREAKING NASA confirms mega tsunami will wipe out Mumbai tonight forward to 10 groups!", 1),
    ("URGENT forward immediately: 500 km/h super cyclone hitting Jaipur desert in 2 hours!", 1),
    ("Snowstorm and -15C blizzard happening right now in Chennai Marina Beach share fast!", 1),
    ("Govt hiding secret Category 9 earthquake weather weapon storm tonight click bit.ly/scam", 1),
    ("100% confirmed acid rain will burn skin across India tonight stay indoors forever!", 1),
    ("SHOCKING viral video from 2015 reused as today flood emergency send money to relief link", 1),
    ("Earth axis tilted causing 70 degree Celsius heatwave tomorrow share with everyone!", 1),
    ("UNBELIEVABLE snow avalanche hits Thar desert Jaisalmer today watch full video link!", 1),
    ("Fake IMD press release claiming school holiday declared for next 30 days click here", 1),
    ("Meteorite storm bringing 600mm rainfall in 5 minutes in Delhi share to save lives!", 1),
    ("WhatsApp forward: radiation storm tonight switch off all mobile phones 12AM to 4AM!", 1),
    ("Viral recycled cyclone video claiming Bhubaneswar completely submerged under 50ft water", 1),
    ("Blizzard warning issued for Kochi beach with heavy snowfall expected tonight!", 1),
    ("Secret alert: 400 km/h tornado destroying Ahmedabad right now forward to all contacts!", 1),
]

NON_SNOW_TROPICAL_CITIES = {
    "Mumbai", "Chennai", "Bengaluru", "Kolkata", "Hyderabad", "Ahmedabad",
    "Pune", "Jaipur", "Jodhpur", "Jaisalmer", "Lucknow", "Varanasi", "Patna",
    "Bhopal", "Bhubaneswar", "Puri", "Guwahati", "Cherrapunji",
    "Thiruvananthapuram", "Kochi", "Visakhapatnam", "Nagpur", "Surat", "Ranchi",
    "Raipur", "Panaji", "New Delhi", "Chandigarh", "Amritsar",
}

SENSATIONAL_PATTERNS = [
    (r"\b(forward to|share fast|share with everyone|whatsapp forward|send to 10)\b", "Viral chain-forward phrasing detected"),
    (r"\b(nasa confirms|secret weapon|govt hiding|100% confirmed|end of world|radiation storm)\b", "Sensationalist conspiracy/hoax keywords"),
    (r"\b(bit\.ly|tinyurl|click here|send money|relief link)\b", "Suspicious clickbait/phishing link pattern"),
    (r"\b(reused|2015|old video|recycled)\b", "Possible recycled/out-of-context media reference"),
    (r"\b([3-9]\d{2}|[1-9]\d{3})\s*(km/h|kmph|mph)\b", "Physically implausible wind speed claim"),
    (r"\b([5-9]\d|1\d{2})\s*°?\s*c\b", "Physically implausible temperature claim (>50°C+)"),
]


class WeatherMLEngine:
    def __init__(self, bundle_path: Path = MODEL_BUNDLE_PATH) -> None:
        self.bundle_path = bundle_path
        self.cat_pipeline: Pipeline
        self.fake_pipeline: Pipeline
        self.cv_accuracy: float = 0.0
        self.training_samples_count: int = len(CATEGORY_TRAINING_SAMPLES)
        self._load_or_train()

    def _load_or_train(self) -> None:
        if self.bundle_path.exists():
            try:
                bundle = joblib.load(self.bundle_path)
                if bundle.get("version") == MODEL_VERSION:
                    self.cat_pipeline = bundle["cat_pipeline"]
                    self.fake_pipeline = bundle["fake_pipeline"]
                    self.cv_accuracy = float(bundle.get("cv_accuracy", 0.94))
                    return
            except Exception:
                pass
        self.train_and_save()

    def train_and_save(self) -> None:
        texts = [t for t, _ in CATEGORY_TRAINING_SAMPLES]
        labels = [y for _, y in CATEGORY_TRAINING_SAMPLES]

        self.cat_pipeline = Pipeline(
            [
                (
                    "tfidf",
                    TfidfVectorizer(
                        ngram_range=(1, 2),
                        min_df=1,
                        max_features=4000,
                        sublinear_tf=True,
                        stop_words="english",
                    ),
                ),
                (
                    "clf",
                    LogisticRegression(
                        max_iter=1000,
                        C=3.0,
                        class_weight="balanced",
                    ),
                ),
            ]
        )

        cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
        scores = cross_val_score(self.cat_pipeline, texts, labels, cv=cv, scoring="accuracy")
        self.cv_accuracy = round(float(np.mean(scores)), 4)
        self.cat_pipeline.fit(texts, labels)

        fake_texts = [t for t, _ in MISINFO_TRAINING_SAMPLES]
        fake_labels = [y for _, y in MISINFO_TRAINING_SAMPLES]
        self.fake_pipeline = Pipeline(
            [
                (
                    "tfidf",
                    TfidfVectorizer(
                        ngram_range=(1, 2),
                        min_df=1,
                        max_features=2000,
                        sublinear_tf=True,
                    ),
                ),
                ("clf", LogisticRegression(max_iter=600, C=2.5, class_weight="balanced")),
            ]
        )
        self.fake_pipeline.fit(fake_texts, fake_labels)

        joblib.dump(
            {
                "version": MODEL_VERSION,
                "cat_pipeline": self.cat_pipeline,
                "fake_pipeline": self.fake_pipeline,
                "cv_accuracy": self.cv_accuracy,
            },
            self.bundle_path,
        )

    def classify_event(self, text: str) -> dict[str, Any]:
        cleaned = (text or "").strip()
        if not cleaned:
            return {
                "category": "Rainfall",
                "confidence": 0.5,
                "probabilities": {c: round(1 / len(EVENT_CATEGORIES), 3) for c in EVENT_CATEGORIES},
                "keywords": [],
            }

        probs = self.cat_pipeline.predict_proba([cleaned])[0]
        classes = list(self.cat_pipeline.classes_)
        best_idx = int(np.argmax(probs))
        best_cat = classes[best_idx]
        best_conf = float(probs[best_idx])

        # Extract top contributing n-grams for explainability
        vectorizer: TfidfVectorizer = self.cat_pipeline.named_steps["tfidf"]
        clf: LogisticRegression = self.cat_pipeline.named_steps["clf"]
        vec = vectorizer.transform([cleaned])
        feature_names = vectorizer.get_feature_names_out()
        class_weights = clf.coef_[best_idx]
        nz_indices = vec.nonzero()[1]
        scored_terms = []
        for idx in nz_indices:
            contribution = float(vec[0, idx] * class_weights[idx])
            if contribution > 0:
                scored_terms.append((feature_names[idx], contribution))
        scored_terms.sort(key=lambda x: x[1], reverse=True)
        keywords = [term for term, _ in scored_terms[:5]]

        prob_map = {cls: round(float(p), 4) for cls, p in zip(classes, probs)}
        return {
            "category": best_cat,
            "confidence": round(best_conf, 4),
            "probabilities": prob_map,
            "keywords": keywords,
        }

    def assess_credibility(
        self,
        *,
        text: str,
        source_type: str,
        predicted_category: str,
        city_info: IndianCity,
        telemetry: Optional[dict[str, Any]] = None,
        has_media: bool = False,
        hashtags: Optional[list[str]] = None,
    ) -> dict[str, Any]:
        reasons: list[str] = []
        lowered = text.lower()
        score = SOURCE_TRUST_BASE.get(source_type, 60.0)

        # 1. ML Fake/Misinfo probability
        fake_prob = float(self.fake_pipeline.predict_proba([text])[0][1])
        if fake_prob >= 0.65:
            score -= 42.0
            reasons.append(f"NLP misinformation classifier flagged hoax pattern ({round(fake_prob * 100)}% risk)")
        elif fake_prob >= 0.42:
            score -= 18.0
            reasons.append(f"Elevated sensationalism score ({round(fake_prob * 100)}% risk)")

        # 2. Linguistic & physical plausibility checks
        for pattern, msg in SENSATIONAL_PATTERNS:
            if re.search(pattern, lowered):
                score -= 22.0
                if msg not in reasons:
                    reasons.append(msg)

        # Impossible meteorology check (e.g., snow/blizzard/avalanche in tropical Indian cities)
        if re.search(r"\b(snow|snowfall|blizzard|avalanche|-1\d°c|-\d+c)\b", lowered):
            if city_info.city in NON_SNOW_TROPICAL_CITIES:
                score -= 48.0
                reasons.append(f"Climatological impossibility: snow/blizzard claimed in {city_info.city} ({city_info.climate_zone})")

        # Excessively shouty / spammy punctuation
        exclamations = text.count("!")
        if exclamations >= 3:
            score -= 8.0
            reasons.append("Excessive exclamation formatting typical of unverified forwards")

        # Hashtag provenance signal
        tags = hashtags or []
        if any(t.lower() == "#imd" for t in tags) and source_type in ("social_imd", "citizen_report"):
            score += 4.0

        if has_media and fake_prob < 0.5:
            score += 7.0
            reasons.append("Corroborating photo/video attachment present")

        # 3. Cross-verification against live/cached Open-Meteo telemetry
        if telemetry:
            temp = telemetry.get("temperature_c")
            rain = telemetry.get("precipitation_mm")
            wind = telemetry.get("wind_speed_kmh")
            if predicted_category in ("Rainfall", "Flooding") and rain is not None:
                if float(rain) >= 1.5:
                    score += 12.0
                    reasons.append(f"Corroborated by observed precipitation ({rain} mm) in {city_info.city}")
                elif float(rain) == 0.0 and temp is not None and float(temp) >= 36.0:
                    score -= 24.0
                    reasons.append(f"Telemetry contradiction: {city_info.city} sensor reports 0.0 mm rain & {temp}°C")
            elif predicted_category == "Heatwaves" and temp is not None:
                if float(temp) >= 38.0:
                    score += 12.0
                    reasons.append(f"Corroborated by high observed temperature ({temp}°C) in {city_info.city}")
                elif float(temp) <= 24.0:
                    score -= 26.0
                    reasons.append(f"Telemetry contradiction: {city_info.city} sensor reports {temp}°C (not heatwave)")
            elif predicted_category == "Strong Winds" and wind is not None:
                if float(wind) >= 28.0:
                    score += 10.0
                    reasons.append(f"Corroborated by elevated wind speed ({wind} km/h) in {city_info.city}")
            elif predicted_category == "Fog" and temp is not None:
                if float(temp) >= 35.0:
                    score -= 22.0
                    reasons.append(f"Telemetry contradiction: {city_info.city} at {temp}°C unlikely to sustain dense fog")

        score = max(3.0, min(99.0, round(score, 1)))

        if source_type in ("open_meteo", "public_dataset") and score >= 75:
            status = "verified"
        elif score < 45.0:
            status = "flagged"
        elif score >= 76.0:
            status = "verified"
        else:
            status = "pending"

        # Severity inference
        severity = "Moderate"
        if re.search(r"\b(red alert|severe|extreme|flash flood|cloudburst|cyclone|gale|submerged|below 30|4[5-9]°?c|4[5-9]\.\d)\b", lowered):
            severity = "Severe"
        elif re.search(r"\b(orange alert|heavy|intense|waterlogging|hailstorm|squall|4[1-4]°?c|dense fog)\b", lowered):
            severity = "High"
        elif re.search(r"\b(light|drizzle|mild|shallow|yellow alert|breeze)\b", lowered):
            severity = "Low"

        if not reasons:
            reasons.append("Consistent meteorological phrasing and source metadata")

        return {
            "credibility_score": score,
            "fake_risk_probability": round(fake_prob, 4),
            "verification_status": status,
            "reasons": reasons,
            "severity": severity,
        }

    @staticmethod
    def _normalize_for_dedup(text: str) -> str:
        t = text.lower()
        t = re.sub(r"https?://\S+", " ", t)
        t = re.sub(r"#\w+", " ", t)
        t = re.sub(r"[^a-z0-9\s]", " ", t)
        t = re.sub(r"\s+", " ", t).strip()
        return t

    @staticmethod
    def _parse_iso(ts: str) -> datetime:
        try:
            dt = datetime.fromisoformat(ts.replace("Z", "+00:00"))
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            return dt
        except Exception:
            return datetime.now(timezone.utc)

    def find_duplicate(
        self,
        *,
        text: str,
        city_info: IndianCity,
        event_timestamp: str,
        candidates: list[dict[str, Any]],
    ) -> Optional[dict[str, Any]]:
        norm_new = self._normalize_for_dedup(text)
        if len(norm_new) < 12:
            return None
        dt_new = self._parse_iso(event_timestamp)

        best_match: Optional[dict[str, Any]] = None
        best_score = 0.0

        for cand in candidates:
            cand_text = f"{cand.get('title', '')} {cand.get('content', '')}"
            norm_cand = self._normalize_for_dedup(cand_text)
            if not norm_cand:
                continue

            dt_cand = self._parse_iso(str(cand.get("event_timestamp", "")))
            hours_diff = abs((dt_new - dt_cand).total_seconds()) / 3600.0
            if hours_diff > 72.0:
                continue

            dist_km = haversine_km(
                city_info.lat,
                city_info.lon,
                float(cand["latitude"]),
                float(cand["longitude"]),
            )
            if dist_km > 120.0:
                continue

            token_score = float(fuzz.token_set_ratio(norm_new, norm_cand))
            partial_score = float(fuzz.partial_ratio(norm_new, norm_cand))
            combined = 0.7 * token_score + 0.3 * partial_score

            threshold = 74.0 if dist_km <= 35.0 else 82.0
            if combined >= threshold and combined > best_score:
                best_score = combined
                best_match = {
                    "duplicate_of_id": cand["id"],
                    "similarity_score": round(combined, 1),
                    "matched_city": cand["city"],
                    "matched_title": cand["title"],
                }

        return best_match


_ENGINE: Optional[WeatherMLEngine] = None


def get_ml_engine() -> WeatherMLEngine:
    global _ENGINE
    if _ENGINE is None:
        _ENGINE = WeatherMLEngine()
    return _ENGINE
