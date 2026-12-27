"""Generate deterministic reference outputs from Python MovieService for parity testing."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

PROJECT_ROOT = Path(__file__).resolve().parent.parent
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from src.movie_service import MovieService


def _clean_rec_list(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    cleaned: List[Dict[str, Any]] = []
    for item in items:
        tmdb_raw = item.get("tmdbId")
        tmdb_val = None
        if tmdb_raw is not None and str(tmdb_raw).strip() not in ("", "nan"):
            try:
                tmdb_val = int(float(tmdb_raw))
            except (TypeError, ValueError):
                tmdb_val = None

        cleaned.append({
            "movieId": int(item["movieId"]),
            "similarity_score": item.get("similarity_score"),
            "predicted_rating": item.get("predicted_rating"),
            "content_score": item.get("content_score"),
            "cf_score": item.get("cf_score"),
            "hybrid_score": item.get("hybrid_score"),
            "estimated_stars": item.get("estimated_stars"),
            "tmdbId": tmdb_val,
        })
    return cleaned


def generate_reference(out_path: Path) -> None:
    service = MovieService()

    # 55 diverse movie IDs for similarity queries (popular, niche, missing TMDB, unicode, classic, modern)
    similarity_movie_ids = [
        1, 2, 3, 6, 10, 16, 19, 25, 32, 47,
        50, 110, 150, 260, 296, 318, 356, 364, 457, 480,
        527, 588, 589, 593, 608, 780, 791, 858, 1107, 1196,
        1198, 1210, 1221, 1270, 1580, 1704, 2028, 2329, 2571, 2851,
        2858, 2959, 3147, 3578, 4051, 4226, 4973, 4993, 5952, 6016,
        6539, 7153, 58559, 60069, 79132,
    ]
    similarity_string_queries = [
        "Toy Story",
        "The Matrix",
        "Amelie",
        "Wall-E",
        "Shawshank",
    ]

    similarity_refs: Dict[str, Any] = {}
    for mid in similarity_movie_ids:
        similarity_refs[str(mid)] = _clean_rec_list(service.recommend_similar(mid, top_n=10))

    similarity_string_refs: Dict[str, Any] = {}
    for q in similarity_string_queries:
        similarity_string_refs[q] = _clean_rec_list(service.recommend_similar(q, top_n=10))

    # 25 historical users spanning varied activity levels
    all_users = service.get_all_users()
    step = max(1, len(all_users) // 25)
    test_users = all_users[::step][:25]

    cf_refs: Dict[str, Any] = {}
    for uid in test_users:
        cf_refs[str(uid)] = _clean_rec_list(service.recommend_collaborative(user_id=uid, top_n=10))

    # Personalized profiles
    profiles = {
        "scifi_classics": {260: 5.0, 2571: 5.0, 79132: 4.5},
        "animation_family": {1: 5.0, 364: 4.5, 60069: 5.0},
        "crime_drama": {318: 5.0, 858: 5.0, 296: 4.5},
        "single_movie": {58559: 5.0},
        "mixed_likes_dislikes": {1: 5.0, 2571: 4.5, 19: 1.0, 2: 2.0},
        "empty": {},
    }

    profile_content_refs: Dict[str, Any] = {}
    for name, ratings in profiles.items():
        if service.content_model:
            profile_content_refs[name] = _clean_rec_list(
                service.content_model.recommend_from_profile(ratings, top_n=10)
            )

    # Hybrid weight configurations for known users + cold-start
    weights = [0.0, 0.25, 0.5, 0.75, 1.0]
    hybrid_known_refs: Dict[str, Any] = {}
    for uid in [1, 42, 105, 314, 610]:
        u_ratings = service.get_user_ratings(uid)
        hybrid_known_refs[str(uid)] = {}
        for w in weights:
            hybrid_known_refs[str(uid)][str(w)] = _clean_rec_list(
                service.recommend_hybrid(
                    user_ratings=u_ratings,
                    user_id=uid,
                    content_weight=w,
                    top_n=10,
                )
            )

    hybrid_cold_start_refs: Dict[str, Any] = {}
    for name, ratings in profiles.items():
        hybrid_cold_start_refs[name] = _clean_rec_list(
            service.recommend_hybrid(
                user_ratings=ratings,
                user_id=None,
                content_weight=0.5,
                top_n=10,
            )
        )

    # Popular & highest rated rankings
    popular_all = [
        {"movieId": int(m["movieId"]), "vote_count": int(m["vote_count"])}
        for m in service.get_popular_movies(limit=20)
    ]
    popular_scifi = [
        {"movieId": int(m["movieId"]), "vote_count": int(m["vote_count"])}
        for m in service.get_popular_movies(limit=15, genre="Sci-Fi")
    ]
    highest_all = [
        {"movieId": int(m["movieId"]), "weighted_rating": float(m["weighted_rating"])}
        for m in service.get_highest_rated_movies(limit=20)
    ]
    highest_drama = [
        {"movieId": int(m["movieId"]), "weighted_rating": float(m["weighted_rating"])}
        for m in service.get_highest_rated_movies(limit=15, genre="Drama")
    ]

    # Search cases
    search_cases = [
        {"name": "amelie", "query": "Amelie", "genre": None, "year_range": None, "min_rating": 0.0, "limit": 10},
        {"name": "wall_e", "query": "Wall-E", "genre": None, "year_range": None, "min_rating": 0.0, "limit": 10},
        {"name": "matrix_scifi", "query": "Matrix", "genre": "Sci-Fi", "year_range": [1995, 2005], "min_rating": 3.5, "limit": 10},
        {"name": "drama_90s", "query": "", "genre": "Drama", "year_range": [1990, 1999], "min_rating": 4.0, "limit": 15},
    ]
    search_refs: Dict[str, List[int]] = {}
    for case in search_cases:
        res = service.search_movies(
            query=case["query"],
            genre=case["genre"],
            year_range=tuple(case["year_range"]) if case["year_range"] else None,
            min_rating=case["min_rating"],
            limit=case["limit"],
        )
        search_refs[case["name"]] = [int(m["movieId"]) for m in res]

    # Missing TMDB IDs check
    missing_tmdb_ids = [791, 1107, 2851, 4051, 26587, 32600, 40697, 79299]

    payload = {
        "similarityById": similarity_refs,
        "similarityByQuery": similarity_string_refs,
        "collaborativeUsers": cf_refs,
        "profiles": profiles,
        "profileContent": profile_content_refs,
        "hybridKnown": hybrid_known_refs,
        "hybridColdStart": hybrid_cold_start_refs,
        "popularAll": popular_all,
        "popularScifi": popular_scifi,
        "highestAll": highest_all,
        "highestDrama": highest_drama,
        "searchCases": search_cases,
        "searchRefs": search_refs,
        "missingTmdbIds": missing_tmdb_ids,
    }

    out_path.write_text(json.dumps(payload), encoding="utf-8")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out", required=True)
    args = parser.parse_args()
    generate_reference(Path(args.out))


if __name__ == "__main__":
    main()
