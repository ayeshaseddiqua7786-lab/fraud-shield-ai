import ipaddress
import os
import time
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv
from fastapi import FastAPI, File, Header, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from PIL import Image, UnidentifiedImageError
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from fraudshield.ai_service import analyze_with_gemini, check_safe_browsing, gemini_configured
from fraudshield.auth import verify_firebase_token
from fraudshield.firestore_store import cloud_store
from fraudshield.gmail import (
    create_authorization_url,
    exchange_oauth_code,
    gmail_profile,
    list_recent_messages,
    revoke_gmail_token,
)
from fraudshield.schemas import AnalysisResponse, ContentRequest, PreferenceRequest, URLRequest


load_dotenv(Path(__file__).resolve().parents[2] / ".env")
MAX_BODY_BYTES = 6 * 1024 * 1024
MAX_IMAGE_BYTES = 5 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}


class RequestSizeLimitMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers", []))
        content_length = headers.get(b"content-length")
        if content_length:
            try:
                if int(content_length) > MAX_BODY_BYTES:
                    await JSONResponse({"detail": "Request body exceeds the 6 MB limit."}, status_code=413)(scope, receive, send)
                    return
            except ValueError:
                await JSONResponse({"detail": "Invalid Content-Length header."}, status_code=400)(scope, receive, send)
                return

        received = 0

        async def limited_receive() -> Message:
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > MAX_BODY_BYTES:
                    raise RequestTooLarge
            return message

        try:
            await self.app(scope, limited_receive, send)
        except RequestTooLarge:
            await JSONResponse({"detail": "Request body exceeds the 6 MB limit."}, status_code=413)(scope, receive, send)


class RequestTooLarge(Exception):
    pass


app = FastAPI(title="Fraud Shield API", version="1.0.0")
app.add_middleware(RequestSizeLimitMiddleware)
allowed_origins = [origin.strip() for origin in os.getenv("FRONTEND_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


_analysis_requests: dict[str, list[float]] = {}


@app.middleware("http")
async def analysis_rate_limit(request: Request, call_next):
    if request.method == "POST" and request.url.path.startswith("/api/analyze/"):
        now = time.time()
        key = request.client.host if request.client else "unknown"
        timestamps = [stamp for stamp in _analysis_requests.get(key, []) if now - stamp < 60]
        if len(timestamps) >= 30:
            return JSONResponse({"detail": "Too many analysis requests. Please try again shortly."}, status_code=429)
        timestamps.append(now)
        _analysis_requests[key] = timestamps
    return await call_next(request)


@app.get("/api/health")
async def health() -> dict[str, object]:
    return {
        "status": "ok",
        "gemini_configured": gemini_configured(),
        "model": os.getenv("GEMINI_MODEL", "gemini-3-flash-preview"),
        "firebase_admin_configured": bool(os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON") or os.getenv("GOOGLE_APPLICATION_CREDENTIALS")),
        "gmail_oauth_configured": bool(os.getenv("GOOGLE_OAUTH_CLIENT_ID") and os.getenv("GOOGLE_OAUTH_CLIENT_SECRET") and os.getenv("GOOGLE_OAUTH_REDIRECT_URI")),
        "safe_browsing_configured": bool(os.getenv("GOOGLE_SAFE_BROWSING_API_KEY", "").strip()),
    }


@app.get("/health")
async def short_health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/analyze/message", response_model=AnalysisResponse)
async def analyze_message(request: ContentRequest) -> AnalysisResponse:
    return await analyze_with_gemini(content=request.content, content_kind="text message")


@app.post("/api/analyze/email", response_model=AnalysisResponse)
async def analyze_email(request: ContentRequest) -> AnalysisResponse:
    return await analyze_with_gemini(content=request.content, content_kind="email")


@app.post("/api/analyze/url", response_model=AnalysisResponse)
async def analyze_url(request: URLRequest) -> AnalysisResponse:
    try:
        parsed = urlsplit(request.content)
        hostname = parsed.hostname
        if parsed.scheme.lower() not in {"http", "https"} or not hostname:
            raise ValueError
        port = parsed.port
    except ValueError as error:
        raise HTTPException(status_code=422, detail="Provide a valid HTTP or HTTPS URL.") from error

    flags: list[str] = []
    try:
        ipaddress.ip_address(hostname)
        flags.append("The hostname is a literal IP address rather than a conventional domain.")
    except ValueError:
        pass
    if hostname.lower().startswith("xn--") or ".xn--" in hostname.lower():
        flags.append("The domain includes an internationalized punycode label; check for lookalike characters.")
    if parsed.username is not None or parsed.password is not None:
        flags.append("The URL contains user-info before the hostname, a pattern that can obscure the destination.")
    if parsed.scheme.lower() != "https":
        flags.append("The URL does not use HTTPS. HTTPS alone would not prove a site is trustworthy.")
    if port not in (None, 80, 443):
        flags.append("The URL specifies a non-standard port.")
    if len(hostname.split(".")) > 4:
        flags.append("The hostname has several subdomain levels; verify the registrable domain carefully.")
    if len(request.content) > 160:
        flags.append("The URL is unusually long; inspect redirects and encoded parameters with care.")
    if "@" in request.content:
        flags.append("The URL contains an @ character; confirm which part is the actual hostname.")
    if any(token in (parsed.path + "?" + parsed.query).lower() for token in ("login", "verify", "wallet", "password", "payment")):
        flags.append("The path or query includes account, credential, or payment-related language.")

    domain = hostname.encode("idna").decode("ascii").lower()
    reputation = await check_safe_browsing(request.content)
    static_context = {
        "domain": domain,
        "uses_https": parsed.scheme.lower() == "https",
        "reputation_status": reputation["label"],
        "heuristic_flags": flags,
        "warning": "This URL was parsed as text only and was not opened, resolved, or fetched.",
    }
    result = await analyze_with_gemini(content=request.content, content_kind="URL", context=static_context)
    result.domain = domain
    result.uses_https = parsed.scheme.lower() == "https"
    result.reputation_status = reputation["label"]
    result.red_flags = list(dict.fromkeys([*flags, *result.red_flags]))[:8]
    return result


@app.post("/api/me/profile")
async def update_profile(payload: dict, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    uid = decoded["uid"]
    allowed = {key: payload[key] for key in ("display_name", "photo_url") if isinstance(payload.get(key), (str, type(None)))}
    if len(str(allowed.get("display_name", ""))) > 120:
        raise HTTPException(status_code=422, detail="Display name is too long.")
    allowed["email"] = decoded.get("email")
    cloud_store.put_profile(uid, allowed)
    return cloud_store.get_profile(uid) or allowed


@app.get("/api/me/profile")
async def me_profile(authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    uid = decoded["uid"]
    profile = cloud_store.get_profile(uid) or {}
    profile.setdefault("uid", uid)
    profile.setdefault("email", decoded.get("email"))
    profile.setdefault("display_name", decoded.get("name") or decoded.get("email", "").split("@")[0])
    profile.setdefault("email_verified", bool(decoded.get("email_verified")))
    cloud_store.put_profile(uid, profile)
    return profile


@app.post("/api/me/scans")
async def save_scan(payload: dict, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    uid = decoded["uid"]
    scan_id = str(payload.get("id", ""))
    if not scan_id:
        raise HTTPException(status_code=422, detail="Scan id is required.")
    stored = {
        "type": payload.get("type"),
        "created_at": payload.get("createdAt"),
        "analysis": payload.get("analysis"),
    }
    if stored["type"] not in {"message", "email", "url", "image"}:
        raise HTTPException(status_code=422, detail="Invalid scan type.")
    if not isinstance(stored["analysis"], dict):
        raise HTTPException(status_code=422, detail="Invalid analysis result.")
    cloud_store.add_scan(uid, scan_id, stored)
    return {"saved": True, "id": scan_id}


@app.get("/api/me/scans")
async def get_scans(scan_type: str | None = None, limit: int = 50, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    if limit < 1 or limit > 200:
        raise HTTPException(status_code=422, detail="Limit must be between 1 and 200.")
    scans = cloud_store.list_scans(decoded["uid"], limit=limit, scan_type=scan_type)
    return {"scans": [
        {"id": scan["id"], "type": scan.get("type"), "createdAt": scan.get("created_at"), "analysis": scan.get("analysis")}
        for scan in scans
    ]}


@app.delete("/api/me/scans/{scan_id}")
async def delete_scan(scan_id: str, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    cloud_store.delete_scan(decoded["uid"], scan_id)
    return {"deleted": True}


@app.delete("/api/me/scans")
async def clear_scans(authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    cloud_store.clear_scans(decoded["uid"])
    return {"deleted": True}


@app.get("/api/me/preferences")
async def get_preferences(authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    return cloud_store.get_preference(decoded["uid"])


@app.post("/api/me/preferences")
async def update_preferences(payload: PreferenceRequest, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    cloud_store.set_preference(decoded["uid"], payload.model_dump())
    return payload.model_dump()


@app.get("/api/me/notifications")
async def get_notifications(limit: int = 50, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    return {"notifications": cloud_store.list_notifications(decoded["uid"], limit=limit)}


@app.patch("/api/me/notifications/{notification_id}/read")
async def mark_notification_read(notification_id: str, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    cloud_store.mark_notification_read(decoded["uid"], notification_id)
    return {"read": True}


@app.delete("/api/me/notifications/{notification_id}")
async def delete_notification(notification_id: str, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    cloud_store.delete_notification(decoded["uid"], notification_id)
    return {"deleted": True}


@app.delete("/api/me")
async def delete_account(authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    uid = decoded["uid"]
    gmail = cloud_store.get_connected_account(uid, "gmail")
    if gmail:
        revoke_gmail_token(gmail)
    cloud_store.clear_scans(uid)
    try:
        from firebase_admin import auth
        auth.delete_user(uid)
    except Exception:
        raise HTTPException(status_code=502, detail="The authentication account could not be deleted. Cloud data was cleared.")
    return {"deleted": True}


@app.get("/api/me/gmail/status")
async def gmail_status(authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    account = cloud_store.get_connected_account(decoded["uid"], "gmail")
    return {
        "connected": bool(account),
        "email": account.get("emailAddress") if account else None,
    }


@app.get("/api/me/gmail/connect")
async def gmail_connect(authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    state = decoded["uid"]
    return {"authorization_url": create_authorization_url(state)}


@app.post("/api/me/gmail/callback")
async def gmail_callback(payload: dict, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    code = str(payload.get("code", ""))
    if not code:
        raise HTTPException(status_code=422, detail="Authorization code is required.")
    tokens = exchange_oauth_code(code)
    profile = gmail_profile(tokens)
    account = {
        "emailAddress": profile["emailAddress"],
        "messagesTotal": profile["messagesTotal"],
        "access_token": tokens["access_token"],
        "refresh_token": tokens.get("refresh_token"),
        "scopes": tokens["scopes"],
    }
    cloud_store.set_connected_account(decoded["uid"], "gmail", account)
    return {"connected": True, "email": profile["emailAddress"]}


@app.get("/api/me/gmail/messages")
async def gmail_messages(limit: int = 10, authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    account = cloud_store.get_connected_account(decoded["uid"], "gmail")
    if not account:
        raise HTTPException(status_code=409, detail="Connect Gmail before synchronizing messages.")
    messages = list_recent_messages(account, max_results=min(limit, 50))
    return {"messages": messages}


@app.delete("/api/me/gmail")
async def gmail_disconnect(authorization: str = Header(...)):
    decoded = verify_firebase_token(authorization)
    uid = decoded["uid"]
    account = cloud_store.get_connected_account(uid, "gmail")
    if account:
        revoke_gmail_token(account)
    cloud_store.delete_connected_account(uid, "gmail")
    return {"disconnected": True}


@app.post("/api/analyze/image", response_model=AnalysisResponse)
async def analyze_image(file: UploadFile = File(...)) -> AnalysisResponse:
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(status_code=415, detail="Upload a PNG, JPEG, or WebP image.")
    content = await file.read(MAX_IMAGE_BYTES + 1)
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or smaller.")
    if not content:
        raise HTTPException(status_code=400, detail="The uploaded image is empty.")
    try:
        with Image.open(BytesIO(content)) as image:
            if image.format not in {"PNG", "JPEG", "WEBP"}:
                raise HTTPException(status_code=415, detail="Upload a valid PNG, JPEG, or WebP image.")
            if image.width * image.height > 24_000_000:
                raise HTTPException(status_code=413, detail="Image dimensions exceed the 24-megapixel limit.")
            image.verify()
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise HTTPException(status_code=415, detail="The uploaded file is not a valid supported image.") from error
    return await analyze_with_gemini(
        content=content,
        content_kind="screenshot image",
        image_mime_type=file.content_type,
    )


@app.get("/")
async def root() -> dict[str, object]:
    return {
        "service": "Fraud Shield API",
        "status": "ok",
        "health": "/health",
        "api_health": "/api/health",
        "documentation": "/docs",
        "frontend": "https://fraud-shield-ai-sigma.vercel.app",
    }
