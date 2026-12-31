import hmac
import os
from collections import Counter
from fastapi import FastAPI, HTTPException, status, Header, Depends
from pydantic import BaseModel
from typing import List, Optional
from uuid import UUID
from supabase import create_client, Client

# Import the psychometric engine functions
from matching_engine.scoring import calculate_similarity, calculate_complementarity
from matching_engine.penalties import get_toxicity_multiplier, get_redemption_multiplier, get_ghosting_multiplier
from matching_engine.calibration import get_calibration_multiplier
from matching_engine.global_match import WeightedEdge, max_weight_b_matching
from matching_engine.reply_probability import (
    compute_style_pair_coop_stats,
    compute_user_reply_stats,
    estimate_mutual_reply_probability,
    reply_probability_multiplier,
)

# Initialize FastAPI App
app = FastAPI(
    title="Antidote EV Matchmaking API",
    description="Python FastAPI backend serving psychometric Expected Value matchmaking calculation.",
    version="1.0.0"
)

# Initialize Supabase Admin/Service Client
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "")
SUPABASE_JWT_SECRET = os.getenv("SUPABASE_JWT_SECRET", "")

supabase_client: Optional[Client] = None
if SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY:
    try:
        supabase_client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
        print("[supabase] Admin client connected successfully.")
    except Exception as e:
        print(f"[supabase] Connection error: {e}")
else:
    print("[supabase] Warning: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY not configured in environment.")

# --- Schemas ---

class ProfileSubmit(BaseModel):
    user_id: UUID
    name: str
    age: int
    city: str
    gender: str
    orientation: str
    cognitive_depth: float
    conscientiousness: float
    extraversion: float
    attachment_style: str
    avg_response_time: float
    top_priority: str
    hesitated: Optional[bool] = False
    redemption_quota: Optional[int] = 0
    avoidant_bias: Optional[float] = 0.0
    ghosting_count: Optional[int] = 0

class MatchResponse(BaseModel):
    id: UUID
    name: str
    age: int
    city: str
    img: Optional[str] = None
    ev_score: float
    similarity_pct: float
    complementarity_label: str
    attachment_safety: str
    distance_km: Optional[float] = None
    is_auto_expanded: Optional[bool] = False

class VoiceMessageSend(BaseModel):
    match_id: UUID
    sender_id: UUID
    media_url: str
    duration: float

class VoteSubmit(BaseModel):
    match_id: UUID
    user_id: UUID
    vote: str # 'unlock' | 'cancel'

class PressureSubmit(BaseModel):
    match_id: UUID
    user_id: UUID
    scenario_id: str
    style: str # 'Avoidant' | 'Anxious' | 'Secure'
    response_time: float
    hesitated: bool

class PsychometricLedgerSubmit(BaseModel):
    attachment_style: str
    avg_response_time: float
    extraversion: float
    ev_score: Optional[float] = None

# --- JWT Authentication Dependency ---

async def get_current_user_id(authorization: Optional[str] = Header(None)) -> str:
    """
    Extracts and verifies the Supabase JWT token from Authorization header.
    Returns the authenticated user UUID string.
    """
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header."
        )
    token = authorization.split(" ")[1].strip()

    # 1. Verify via Supabase Auth client if available
    if supabase_client:
        try:
            user_res = supabase_client.auth.get_user(token)
            if user_res and user_res.user:
                return str(user_res.user.id)
        except Exception as e:
            print(f"[jwt] Supabase auth.get_user notice: {e}")

    # 2. Verify via SUPABASE_JWT_SECRET if configured
    if SUPABASE_JWT_SECRET:
        try:
            import jwt
            payload = jwt.decode(token, SUPABASE_JWT_SECRET, algorithms=["HS256"], audience="authenticated")
            if "sub" in payload:
                return str(payload["sub"])
        except Exception as e:
            print(f"[jwt] JWT signature decode notice: {e}")

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired JWT token."
    )


async def verify_cron_secret(authorization: Optional[str] = Header(None)) -> None:
    """Requires a configured bearer secret for scheduled maintenance jobs."""
    expected = os.getenv("MATCHING_ENGINE_CRON_SECRET") or os.getenv("CRON_SECRET") or ""
    if not expected:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Cron authentication is not configured."
        )
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization header."
        )
    token = authorization.split(" ", 1)[1].strip()
    if not hmac.compare_digest(token, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid cron credentials."
        )


def _require_active_match_member(match_id: UUID, current_user_id: str) -> dict:
    """Fetches a match and ensures the authenticated caller is an active participant."""
    match_res = supabase_client.table("matches").select("*").eq("id", str(match_id)).execute()
    if not match_res.data:
        raise HTTPException(status_code=404, detail="Match not found.")
    match_info = match_res.data[0]
    if current_user_id not in (match_info.get("user_p"), match_info.get("user_q")):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not a participant in this match.")
    match_status = match_info.get("status")
    if match_status is not None and match_status != "active":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Match is not active.")
    return match_info

# --- Endpoints ---

@app.post("/api/verify/liveness")
@app.post("/api/webhooks/identity")
async def retired_liveness_verification():
    raise HTTPException(status_code=status.HTTP_410_GONE, detail="Liveness verification is disabled.")

@app.post("/api/ledger/record")
async def record_ledger_jwt(
    data: PsychometricLedgerSubmit,
    current_user_id: str = Depends(get_current_user_id)
):
    """
    JWT-authenticated endpoint for writing into psychometric_ledger.
    Uses backend service_role client to upsert ledger records, which are locked from direct client writes.
    """
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase client not connected."
        )

    try:
        ev = data.ev_score if data.ev_score is not None else (data.extraversion * 100.0)
        res = supabase_client.table("psychometric_ledger").upsert({
            "user_id": current_user_id,
            "primary_marker": data.attachment_style.upper(),
            "avg_decision_latency": data.avg_response_time,
            "ev_score": ev
        }).execute()
        return {"status": "ok", "user_id": current_user_id, "data": res.data}
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Ledger record failed: {e}"
        )

@app.post("/api/profile/submit", status_code=status.HTTP_201_CREATED)
async def submit_profile(
    profile: ProfileSubmit,
    current_user_id: str = Depends(get_current_user_id)
):
    """
    Saves or updates a user profile, formats their similarity vector
    [cognitive_depth, conscientiousness] and writes to profiles table.
    """
    if str(profile.user_id) != current_user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot modify another user's profile.")
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )

    # Format vector as string array: '[0.5, 0.6]'
    similarity_vector = [profile.cognitive_depth, profile.conscientiousness]
    
    payload = {
        "id": str(profile.user_id),
        "name": profile.name,
        "age": profile.age,
        "city": profile.city,
        "gender": profile.gender,
        "orientation": profile.orientation,
        "cognitive_depth": profile.cognitive_depth,
        "conscientiousness": profile.conscientiousness,
        "extraversion": profile.extraversion,
        "attachment_style": profile.attachment_style,
        "avg_response_time": profile.avg_response_time,
        "top_priority": profile.top_priority,
        "hesitated": profile.hesitated,
        "redemption_quota": profile.redemption_quota,
        "avoidant_bias": profile.avoidant_bias,
        "ghosting_count": profile.ghosting_count,
        "similarity_vector": similarity_vector
    }

    try:
        res = supabase_client.table("profiles").upsert(payload).execute()
        return {"status": "ok", "message": "Profile updated successfully.", "data": res.data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database update failed: {e}")

@app.get("/api/matches/daily/{user_id}", response_model=List[MatchResponse])
async def get_daily_matches(
    user_id: UUID,
    current_user_id: str = Depends(get_current_user_id)
):
    """
    Finds nearest neighbors by similarity vector, filters candidates,
    calculates EV metrics locally, inserts pairings in matches,
    and returns 3 top matched recommendations.
    """
    if str(user_id) != current_user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot request matches for another user.")
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )

    try:
        # 1. Fetch user's profile
        user_res = supabase_client.table("profiles").select("*").eq("id", str(user_id)).execute()
        if not user_res.data:
            raise HTTPException(status_code=404, detail="User profile not found.")
        user_profile = user_res.data[0]

        # Convert similarity vector representation
        vector_str = user_profile["similarity_vector"]
        
        # 2. Query nearest neighbor profiles using SQL RPC function
        candidates_res = supabase_client.rpc(
            "get_recommended_matches",
            {
                "caller_id": str(user_id),
                "caller_gender": user_profile["gender"],
                "caller_orientation": user_profile["orientation"],
                "caller_vector": vector_str,
                "max_limit": 15 # fetch a small pool to filter locally
            }
        ).execute()

        if not candidates_res.data:
            return []

        # Calculate dynamic target extraversion based on the candidates pool: clamp(mean(E_candidates) * 2.0, 0.6, 1.4)
        avg_candidate_e = sum(candidate["extraversion"] for candidate in candidates_res.data) / len(candidates_res.data) if candidates_res.data else 0.5
        dynamic_target_t = max(0.6, min(1.4, avg_candidate_e * 2.0))

        # Query successful match feedback to construct dynamic toxicity coop counts (avoiding overfitting, N>=100)
        coop_counts = Counter()
        try:
            feedback_res = supabase_client.table("match_feedback").select("style_p, style_q").eq("cooperated", True).execute()
            if feedback_res.data:
                coop_counts = Counter(
                    tuple(sorted([row["style_p"], row["style_q"]])) for row in feedback_res.data
                )
        except Exception as fe:
            print(f"[supabase] match_feedback fetch warning: {fe}")

        user_hesitated = bool(user_profile.get("hesitated", False))
        user_red_quota = int(user_profile.get("redemption_quota", 0))
        user_avoidant_bias = float(user_profile.get("avoidant_bias", 0.0))
        user_ghosting_count = int(user_profile.get("ghosting_count", 0))
        
        m_red_p = float(get_redemption_multiplier(user_red_quota))
        m_ghost_p = float(get_ghosting_multiplier(user_ghosting_count))

        # 3. Calculate final EV compatibility scores locally
        import math
        def get_haversine_distance(lat1, lon1, lat2, lon2):
            if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
                return None
            R = 6371.0
            dlat = math.radians(lat2 - lat1)
            dlon = math.radians(lon2 - lon1)
            a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
            c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
            return R * c

        MIN_CANDIDATE_POOL = 50
        user_radius = user_profile.get("radius_km")
        if user_radius is None:
            user_radius = user_profile.get("radiusKm", 200)

        is_global = user_radius >= 500
        pre_filtered = []
        user_age = int(user_profile["age"])
        user_lat = user_profile.get("latitude")
        user_lon = user_profile.get("longitude")

        for candidate in candidates_res.data:
            candidate_age = int(candidate["age"])
            
            # Age Reciprocity Bracket
            user_min_allowed = max(18, user_age // 2 + 7)
            user_max_allowed = (user_age - 7) * 2
            
            candidate_min_allowed = max(18, candidate_age // 2 + 7)
            candidate_max_allowed = (candidate_age - 7) * 2
            
            if not (user_min_allowed <= candidate_age <= user_max_allowed):
                continue
            if not (candidate_min_allowed <= user_age <= candidate_max_allowed):
                continue

            c_lat = candidate.get("latitude")
            c_lon = candidate.get("longitude")
            c_dist = get_haversine_distance(user_lat, user_lon, c_lat, c_lon)
            
            pre_filtered.append((candidate, c_dist))

        # Iterative auto-expansion
        current_radius = user_radius
        pool_matches = [item for item in pre_filtered if is_global or item[1] is None or item[1] <= current_radius]
        total_compatible = len(pre_filtered)
        target_threshold = min(MIN_CANDIDATE_POOL, total_compatible)
        
        auto_expanded = False
        if not is_global and len(pool_matches) < target_threshold:
            auto_expanded = True
            while len(pool_matches) < target_threshold and current_radius < 500:
                current_radius += 25
                pool_matches = [item for item in pre_filtered if item[1] is None or item[1] <= current_radius]
            if len(pool_matches) < target_threshold:
                pool_matches = pre_filtered # fallback to global

        matches_scored = []
        for candidate, c_dist in pool_matches:
            c_id = UUID(candidate["id"])
            candidate_hesitated = bool(candidate.get("hesitated", False))
            candidate_red_quota = int(candidate.get("redemption_quota", 0))
            candidate_avoidant_bias = float(candidate.get("avoidant_bias", 0.0))
            candidate_ghosting_count = int(candidate.get("ghosting_count", 0))
            
            m_red_q = float(get_redemption_multiplier(candidate_red_quota))
            m_ghost_q = float(get_ghosting_multiplier(candidate_ghosting_count))
            
            sim = float(calculate_similarity(
                user_profile["cognitive_depth"], candidate["cognitive_depth"],
                user_profile["conscientiousness"], candidate["conscientiousness"]
            ))
            
            comp = float(calculate_complementarity(
                user_profile["extraversion"], candidate["extraversion"], target=dynamic_target_t
            ))
            
            pair_key = tuple(sorted([user_profile["attachment_style"], candidate["attachment_style"]]))
            coop_count = coop_counts.get(pair_key, 0)
            
            tox_mult = float(get_toxicity_multiplier(
                user_profile["attachment_style"], candidate["attachment_style"], 
                coop_count=coop_count,
                avoidant_bias_p=user_avoidant_bias,
                avoidant_bias_q=candidate_avoidant_bias
            ))
            
            cheat_mult = float(get_calibration_multiplier(
                user_profile["avg_response_time"], candidate["avg_response_time"],
                hesitated_p=user_hesitated, hesitated_q=candidate_hesitated
            ))

            base_score = (0.6 * sim) + (0.4 * comp)
            final_score = base_score * tox_mult * cheat_mult * m_red_p * m_red_q * m_ghost_p * m_ghost_q
            
            ext_sum = user_profile["extraversion"] + candidate["extraversion"]
            if ext_sum < 0.6:
                comp_label = "Tichá harmónia (Introvert + Introvert)"
            elif ext_sum > 1.4:
                comp_label = "Dynamická energia (Extrovert + Extrovert)"
            else:
                comp_label = "Vyvážená komplementarita"

            is_secure_match = user_profile["attachment_style"] == "Secure" and candidate["attachment_style"] == "Secure"
            safety_label = "Maximálne bezpečné" if is_secure_match else "Štandardné spojenie"

            is_expanded_flag = not is_global and auto_expanded and c_dist is not None and c_dist > user_radius

            matches_scored.append({
                "candidate_profile": candidate,
                "ev_score": float(final_score * 100.0),
                "similarity_pct": float(sim * 100.0),
                "complementarity_label": comp_label,
                "attachment_safety": safety_label,
                "distance_km": c_dist,
                "is_auto_expanded": is_expanded_flag
            })

        # 4. Sort candidates by score descending
        matches_scored.sort(key=lambda x: x["ev_score"], reverse=True)
        top_matches = matches_scored[:3]

        # 5. Insert pairings into matches table to register them for live chat room access
        output = []
        for m in top_matches:
            candidate = m["candidate_profile"]
            sorted_users = sorted([str(user_id), candidate["id"]])
            
            match_payload = {
                "user_p": sorted_users[0],
                "user_q": sorted_users[1],
                "ev_score": m["ev_score"]
            }
            
            match_res = supabase_client.table("matches").upsert(
                match_payload, on_conflict="user_p,user_q"
            ).execute()
            
            if match_res.data:
                match_id = match_res.data[0]["id"]
                output.append(
                    MatchResponse(
                        id=UUID(match_id),
                        name=candidate["name"],
                        age=candidate["age"],
                        city=candidate["city"],
                        ev_score=m["ev_score"],
                        similarity_pct=m["similarity_pct"],
                        complementarity_label=m["complementarity_label"],
                        attachment_safety=m["attachment_safety"],
                        distance_km=m["distance_km"],
                        is_auto_expanded=m["is_auto_expanded"]
                    )
                )

        return output
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Matches generation failed: {e}")

@app.post("/api/messages/send-voice", status_code=status.HTTP_201_CREATED)
async def send_voice_message(
    msg: VoiceMessageSend,
    current_user_id: str = Depends(get_current_user_id)
):
    """
    Inserts a voice message. Evaluates cumulative audio duration in the match.
    Returns status and whether the 180s threshold has been reached.
    """
    if str(msg.sender_id) != current_user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot send a voice message as another user.")
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )

    try:
        _require_active_match_member(msg.match_id, current_user_id)
        # Insert message record
        payload = {
            "match_id": str(msg.match_id),
            "sender_id": str(msg.sender_id),
            "media_url": msg.media_url,
            "duration": msg.duration
        }
        supabase_client.table("messages").insert(payload).execute()

        # Sum durations in this match
        messages_res = supabase_client.table("messages").select("duration").eq("match_id", str(msg.match_id)).execute()
        total_duration = sum(item["duration"] for item in messages_res.data) if messages_res.data else 0.0

        # Trigger Blind Vote state if total duration reaches 180s
        blind_vote_trigger = total_duration >= 180.0

        return {
            "status": "ok",
            "total_duration": total_duration,
            "blind_vote_trigger": blind_vote_trigger
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to record message: {e}")

@app.post("/api/matches/vote", status_code=status.HTTP_200_OK)
async def submit_blind_vote(
    vote: VoteSubmit,
    current_user_id: str = Depends(get_current_user_id)
):
    """
    Registers a vote in Prisoner's Dilemma. 
    If both choose 'unlock', sets matches.is_unlocked = True.
    If either chooses 'cancel', deletes the match.
    """
    if str(vote.user_id) != current_user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot submit a vote as another user.")
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )

    try:
        _require_active_match_member(vote.match_id, current_user_id)
        # Record vote
        vote_payload = {
            "match_id": str(vote.match_id),
            "user_id": str(vote.user_id),
            "vote": vote.vote
        }
        supabase_client.table("blind_votes").upsert(vote_payload).execute()

        # Fetch other partner votes
        votes_res = supabase_client.table("blind_votes").select("*").eq("match_id", str(vote.match_id)).execute()
        
        if len(votes_res.data) == 2:
            vote_p = votes_res.data[0]["vote"]
            vote_q = votes_res.data[1]["vote"]

            # Record feedback to public.match_feedback before updating/deleting the match
            try:
                match_info_res = supabase_client.table("matches").select("user_p, user_q").eq("id", str(vote.match_id)).execute()
                if match_info_res.data:
                    up_id = match_info_res.data[0]["user_p"]
                    uq_id = match_info_res.data[0]["user_q"]
                    
                    p_profile = supabase_client.table("profiles").select("attachment_style").eq("id", up_id).execute()
                    q_profile = supabase_client.table("profiles").select("attachment_style").eq("id", uq_id).execute()
                    
                    if p_profile.data and q_profile.data:
                        style_p = p_profile.data[0]["attachment_style"]
                        style_q = q_profile.data[0]["attachment_style"]
                        
                        cooperated = (vote_p == "unlock" and vote_q == "unlock")
                        supabase_client.table("match_feedback").insert({
                            "match_id": str(vote.match_id),
                            "style_p": style_p,
                            "style_q": style_q,
                            "cooperated": cooperated
                        }).execute()
            except Exception as feedback_err:
                print(f"[supabase] Failed to record match feedback: {feedback_err}")

            if vote_p == "unlock" and vote_q == "unlock":
                # Unlock match (Unblur profile, permit text)
                supabase_client.table("matches").update({"is_unlocked": True}).eq("id", str(vote.match_id)).execute()
                return {"status": "ok", "outcome": "unlocked"}
            else:
                # Veto/Cancel triggered by either player -> delete match permanently (Prisoner's Dilemma)
                supabase_client.table("matches").delete().eq("id", str(vote.match_id)).execute()
                return {"status": "ok", "outcome": "deleted"}
        
        return {"status": "ok", "outcome": "waiting_for_partner"}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Vote processing failed: {e}")

class ClosureSubmit(BaseModel):
    match_id: UUID
    user_id: UUID
    reason: str

@app.post("/api/matches/closure")
async def close_match_protocol(
    closure: ClosureSubmit,
    current_user_id: str = Depends(get_current_user_id)
):
    """
    Closure Protocol (Honorable Exit).
    Closes the match by setting status to 'closed', saving the closure reason,
    and making the chat read-only for both sides. No penalties are applied.
    """
    if str(closure.user_id) != current_user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot close a match as another user.")
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )
    try:
        _require_active_match_member(closure.match_id, current_user_id)
        supabase_client.table("matches").update({
            "status": "closed",
            "closure_reason": closure.reason
        }).eq("id", str(closure.match_id)).execute()
        
        print(f"[closure-protocol] Match {closure.match_id} closed by {closure.user_id}. Reason: {closure.reason}")
        return {"status": "ok", "message": "Match closed under the Closure Protocol."}
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Closure failed: {e}")

@app.post("/api/matches/pressure-submit")
async def submit_pressure_test(
    data: PressureSubmit,
    current_user_id: str = Depends(get_current_user_id)
):
    if str(data.user_id) != current_user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot submit a pressure response as another user.")
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )

    try:
        # 1. Fetch match and enforce active membership
        match_info = _require_active_match_member(data.match_id, current_user_id)

        user_p_id = match_info["user_p"]
        user_q_id = match_info["user_q"]

        # 2. Determine which user is submitting and prepare updates for matches table
        match_update = {}
        is_user_p = str(data.user_id) == user_p_id
        is_user_q = str(data.user_id) == user_q_id

        if not is_user_p and not is_user_q:
            raise HTTPException(status_code=400, detail="User is not part of this match.")

        if is_user_p:
            match_update = {
                "user_p_pressure_response": data.style,
                "user_p_pressure_rt": data.response_time,
                "user_p_pressure_hesitated": data.hesitated
            }
        else:
            match_update = {
                "user_q_pressure_response": data.style,
                "user_q_pressure_rt": data.response_time,
                "user_q_pressure_hesitated": data.hesitated
            }

        # 3. Update profiles completed_pressure_scenarios and new style/response_time/hesitated
        profile_res = supabase_client.table("profiles").select("*").eq("id", str(data.user_id)).execute()
        if profile_res.data:
            p_data = profile_res.data[0]
            scenarios = p_data.get("completed_pressure_scenarios") or []
            if data.scenario_id not in scenarios:
                scenarios.append(data.scenario_id)
            
            # Blend response time
            old_rt = p_data.get("avg_response_time", 3.0)
            new_rt = (old_rt + data.response_time) / 2.0
            
            # Update profile in database
            supabase_client.table("profiles").update({
                "attachment_style": data.style,
                "avg_response_time": new_rt,
                "hesitated": data.hesitated,
                "completed_pressure_scenarios": scenarios
            }).eq("id", str(data.user_id)).execute()

        # Update the matches table
        supabase_client.table("matches").update(match_update).eq("id", str(data.match_id)).execute()

        # Fetch the updated match info to check if both users have submitted
        updated_match_res = supabase_client.table("matches").select("*").eq("id", str(data.match_id)).execute()
        updated_match = updated_match_res.data[0]

        res_p = updated_match.get("user_p_pressure_response")
        res_q = updated_match.get("user_q_pressure_response")

        if res_p and res_q:
            # Both have submitted! Perform re-scoring and set status to completed.
            p_profile_res = supabase_client.table("profiles").select("*").eq("id", user_p_id).execute()
            q_profile_res = supabase_client.table("profiles").select("*").eq("id", user_q_id).execute()

            if p_profile_res.data and q_profile_res.data:
                profile_p = p_profile_res.data[0]
                profile_q = q_profile_res.data[0]

                # We calculate dynamic target extraversion based on these two users as a fallback, or fetch all active profiles
                sim = float(calculate_similarity(
                    profile_p["cognitive_depth"], profile_q["cognitive_depth"],
                    profile_p["conscientiousness"], profile_q["conscientiousness"]
                ))
                comp = float(calculate_complementarity(
                    profile_p["extraversion"], profile_q["extraversion"], target=1.0
                ))

                # Query match feedback
                coop_counts = Counter()
                try:
                    feedback_res = supabase_client.table("match_feedback").select("style_p, style_q").eq("cooperated", True).execute()
                    if feedback_res.data:
                        coop_counts = Counter(
                            tuple(sorted([row["style_p"], row["style_q"]])) for row in feedback_res.data
                        )
                except Exception:
                    pass

                pair_key = tuple(sorted([profile_p["attachment_style"], profile_q["attachment_style"]]))
                coop_count = coop_counts.get(pair_key, 0)

                tox_mult = float(get_toxicity_multiplier(
                    profile_p["attachment_style"], profile_q["attachment_style"],
                    coop_count=coop_count,
                    avoidant_bias_p=profile_p.get("avoidant_bias", 0.0),
                    avoidant_bias_q=profile_q.get("avoidant_bias", 0.0)
                ))

                cheat_mult = float(get_calibration_multiplier(
                    profile_p["avg_response_time"], profile_q["avg_response_time"],
                    hesitated_p=profile_p.get("hesitated", False), hesitated_q=profile_q.get("hesitated", False)
                ))

                m_red_p = float(get_redemption_multiplier(profile_p.get("redemption_quota", 0)))
                m_red_q = float(get_redemption_multiplier(profile_q.get("redemption_quota", 0)))
                m_ghost_p = float(get_ghosting_multiplier(profile_p.get("ghosting_count", 0)))
                m_ghost_q = float(get_ghosting_multiplier(profile_q.get("ghosting_count", 0)))

                base_score = (0.6 * sim) + (0.4 * comp)
                final_score = base_score * tox_mult * cheat_mult * m_red_p * m_red_q * m_ghost_p * m_ghost_q
                new_ev_score = float(final_score * 100.0)

                # Update match in database
                supabase_client.table("matches").update({
                    "ev_score": new_ev_score,
                    "pressure_test_status": "completed"
                }).eq("id", str(data.match_id)).execute()

                print(f"[pressure-chat] Match {data.match_id} re-scored. New EV: {new_ev_score:.2f}%")
                return {
                    "status": "ok",
                    "pressure_test_status": "completed",
                    "new_ev_score": new_ev_score
                }

        return {
            "status": "ok",
            "pressure_test_status": "active",
            "message": "Response submitted, waiting for partner."
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Pressure test submit failed: {e}")

@app.post("/api/cron/ghosting-check")
async def run_ghosting_check(_: None = Depends(verify_cron_secret)):
    """
    Cron endpoint that scans active matches, identifies those idle for 48h (warns)
    or 72h (ghosted - deletes match and penalises the ghoster).
    """
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )
        
    try:
        matches_res = supabase_client.table("matches").select("*").eq("status", "active").execute()
        
        warned_count = 0
        ghosted_count = 0
        
        import datetime
        from dateutil.parser import parse
        
        now = datetime.datetime.now(datetime.timezone.utc)
        
        for match in matches_res.data:
            # Safely check last interaction date
            last_interaction = parse(match.get("last_interaction_at") or match["created_at"])
            diff_hours = (now - last_interaction).total_seconds() / 3600.0
            
            if diff_hours >= 72.0:
                last_sender = match.get("last_sender_id")
                if not last_sender:
                    ghoster_id = match["user_q"]
                else:
                    ghoster_id = match["user_q"] if last_sender == match["user_p"] else match["user_p"]
                
                # Fetch profile
                profile_res = supabase_client.table("profiles").select("ghosting_count, avoidant_bias").eq("id", ghoster_id).execute()
                if profile_res.data:
                    current_ghost = profile_res.data[0].get("ghosting_count", 0)
                    current_bias = profile_res.data[0].get("avoidant_bias", 0.0)
                    
                    supabase_client.table("profiles").update({
                        "ghosting_count": current_ghost + 1,
                        "avoidant_bias": min(1.0, current_bias + 0.2)
                    }).eq("id", ghoster_id).execute()
                
                supabase_client.table("matches").update({
                    "status": "deleted",
                    "closure_reason": "Automatičené zrušenie pre nečinnosť (Ghosting)"
                }).eq("id", match["id"]).execute()
                
                ghosted_count += 1
                
            elif diff_hours >= 48.0:
                warned_count += 1
                print(f"[ghosting-check] Warning user: match {match['id']} has been idle for 48h.")
                
        return {
            "status": "ok",
            "message": "Ghosting detection check completed.",
            "warned_matches": warned_count,
            "ghosted_matches": ghosted_count
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Ghosting cron failed: {e}")


@app.post("/api/cron/daily-global-match")
async def run_daily_global_match(_: None = Depends(verify_cron_secret)):
    """
    Cron endpoint that refreshes empirical mutual reply probabilities and runs
    global maximum-weight b-matching with inbound exposure capping (out_cap=3, in_cap=10).
    """
    if not supabase_client:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase connection not initialized on backend."
        )

    try:
        profiles = (supabase_client.table("profiles").select("*").eq("status", "ACTIVE").execute()).data or []
        matches = (supabase_client.table("matches").select("id,user_p,user_q,status").execute()).data or []
        messages = (supabase_client.table("messages").select("id,match_id,sender_id,created_at").execute()).data or []
        feedback = (supabase_client.table("match_feedback").select("match_id,user_p,style_p,cooperated").execute()).data or []

        profile_by_id = {str(p["id"]): p for p in profiles}
        match_by_id = {str(m["id"]): m for m in matches}
        existing_pairs = {
            tuple(sorted((str(m["user_p"]), str(m["user_q"]))))
            for m in matches
        }
        active_counts: Counter = Counter()
        for m in matches:
            if m.get("status") == "active":
                active_counts[str(m["user_p"])] += 1
                active_counts[str(m["user_q"])] += 1

        resolved_feedback = []
        for row in feedback:
            m = match_by_id.get(str(row.get("match_id", "")))
            if not m:
                continue
            actor = str(row.get("user_p", ""))
            partner_id = str(m["user_q"]) if str(m["user_p"]) == actor else str(m["user_p"])
            partner = profile_by_id.get(partner_id)
            if partner and row.get("style_p") and partner.get("attachment_style"):
                resolved_feedback.append({
                    "style_p": row["style_p"],
                    "style_q": partner["attachment_style"],
                    "cooperated": bool(row.get("cooperated")),
                })

        user_stats = compute_user_reply_stats(matches, messages)
        style_stats = compute_style_pair_coop_stats(resolved_feedback)

        edges: list[WeightedEdge] = []
        for v in profiles:
            vid = str(v["id"])
            for c in profiles:
                cid = str(c["id"])
                if vid == cid:
                    continue
                if active_counts[cid] >= 5:
                    continue
                if tuple(sorted((vid, cid))) in existing_pairs:
                    continue
                sim = float(calculate_similarity(
                    v.get("cognitive_depth", 0.5), c.get("cognitive_depth", 0.5),
                    v.get("conscientiousness", 0.5), c.get("conscientiousness", 0.5),
                ))
                comp = float(calculate_complementarity(
                    v.get("extraversion", 0.5), c.get("extraversion", 0.5),
                ))
                tox = float(get_toxicity_multiplier(
                    v.get("attachment_style", "Secure"), c.get("attachment_style", "Secure"),
                    avoidant_bias_p=float(v.get("avoidant_bias") or 0.0),
                    avoidant_bias_q=float(c.get("avoidant_bias") or 0.0),
                ))
                m_red = float(get_redemption_multiplier(int(c.get("redemption_quota") or 0)))
                m_ghost = float(get_ghosting_multiplier(int(c.get("ghosting_count") or 0)))
                p_mutual = estimate_mutual_reply_probability(
                    vid, cid,
                    v.get("attachment_style"), c.get("attachment_style"),
                    user_stats, style_stats,
                )
                weight = ((0.6 * sim) + (0.4 * comp)) * 100.0 * tox * m_red * m_ghost * reply_probability_multiplier(p_mutual)
                if weight > 0.0:
                    edges.append(WeightedEdge(viewer_id=vid, candidate_id=cid, weight=weight))

        chosen = max_weight_b_matching(edges, out_cap=3, in_cap=10, improve_swaps=True)
        return {
            "status": "ok",
            "eligible_edges": len(edges),
            "assigned_picks": len(chosen),
            "total_weight": round(sum(e.weight for e in chosen), 2),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Daily global matching cron failed: {e}")

