import os

from fastapi import HTTPException


SCOPES = [
    "https://www.googleapis.com/auth/gmail.readonly",
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
]


def oauth_configured() -> bool:
    return bool(os.getenv("GOOGLE_OAUTH_CLIENT_ID") and os.getenv("GOOGLE_OAUTH_CLIENT_SECRET") and os.getenv("GOOGLE_OAUTH_REDIRECT_URI"))


def create_authorization_url(state: str) -> str:
    if not oauth_configured():
        raise HTTPException(status_code=503, detail="Gmail OAuth is not configured. Set GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, and GOOGLE_OAUTH_REDIRECT_URI.")
    from google_auth_oauthlib.flow import Flow

    config = {
        "web": {
            "client_id": os.getenv("GOOGLE_OAUTH_CLIENT_ID"),
            "client_secret": os.getenv("GOOGLE_OAUTH_CLIENT_SECRET"),
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
        }
    }
    flow = Flow.from_client_config(config, scopes=SCOPES)
    flow.redirect_uri = os.getenv("GOOGLE_OAUTH_REDIRECT_URI")
    url, _ = flow.authorization_url(access_type="offline", include_granted_scopes="true", prompt="consent", state=state)
    return url


def exchange_oauth_code(code: str) -> dict:
    if not oauth_configured():
        raise HTTPException(status_code=503, detail="Gmail OAuth is not configured.")
    from google_auth_oauthlib.flow import Flow

    config = {
        "web": {
            "client_id": os.getenv("GOOGLE_OAUTH_CLIENT_ID"),
            "client_secret": os.getenv("GOOGLE_OAUTH_CLIENT_SECRET"),
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
        }
    }
    flow = Flow.from_client_config(config, scopes=SCOPES)
    flow.redirect_uri = os.getenv("GOOGLE_OAUTH_REDIRECT_URI")
    flow.fetch_token(code=code)
    credentials = flow.credentials
    return {
        "access_token": credentials.token,
        "refresh_token": credentials.refresh_token,
        "expiry": credentials.expiry.isoformat() if credentials.expiry else None,
        "scopes": credentials.scopes or SCOPES,
    }


def refresh_and_build(credentials_data: dict):
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build

    credentials = Credentials(
        token=credentials_data.get("access_token"),
        refresh_token=credentials_data.get("refresh_token"),
        token_uri="https://oauth2.googleapis.com/token",
        client_id=os.getenv("GOOGLE_OAUTH_CLIENT_ID"),
        client_secret=os.getenv("GOOGLE_OAUTH_CLIENT_SECRET"),
        scopes=SCOPES,
    )
    if credentials.expired:
        credentials.refresh(Request())
        credentials_data["access_token"] = credentials.token
    return build("gmail", "v1", credentials=credentials, cache_discovery=False), credentials_data


def gmail_profile(credentials_data: dict) -> dict:
    service, credentials_data = refresh_and_build(credentials_data)
    profile = service.users().getProfile(userId="me").execute()
    return {"emailAddress": profile.get("emailAddress", ""), "messagesTotal": profile.get("messagesTotal", 0), "credentials": credentials_data}


def list_recent_messages(credentials_data: dict, max_results: int = 10) -> list[dict]:
    service, credentials_data = refresh_and_build(credentials_data)
    listing = service.users().messages().list(userId="me", maxResults=min(max_results, 50), labelIds=["INBOX"]).execute()
    messages = []
    for item in listing.get("messages", []):
        message = service.users().messages().get(userId="me", id=item["id"], format="full").execute()
        headers = {h["name"].lower(): h["value"] for h in message.get("payload", {}).get("headers", [])}
        text = ""
        payload = message.get("payload", {})
        for part in payload.get("parts", []) or []:
            if part.get("mimeType") == "text/plain" and part.get("body", {}).get("data"):
                import base64
                text = base64.urlsafe_b64decode(part["body"]["data"] + "==").decode("utf-8", errors="replace")
                break
        messages.append({
            "id": item["id"],
            "threadId": message.get("threadId"),
            "sender": headers.get("from", ""),
            "subject": headers.get("subject", ""),
            "authentication": {
                "spf": headers.get("authentication-results", "").find("spf=") >= 0,
                "dkim": headers.get("dkim-signature") is not None,
                "received_spf": headers.get("received-spf", ""),
                "authentication_results": headers.get("authentication-results", ""),
            },
            "body": text[:12000],
        })
    return messages


def revoke_gmail_token(credentials_data: dict) -> None:
    import httpx
    token = credentials_data.get("refresh_token") or credentials_data.get("access_token")
    if token:
        httpx.post("https://oauth2.googleapis.com/revoke", params={"token": token}, timeout=10)
