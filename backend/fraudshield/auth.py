import os
from functools import lru_cache

import firebase_admin
from firebase_admin import auth as firebase_auth, credentials
from fastapi import Header, HTTPException


@lru_cache(maxsize=1)
def initialize_firebase_admin():
    if firebase_admin._apps:
        return firebase_admin.get_app()

    service_account_json = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON")
    credential_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
    if service_account_json:
        import json
        cred = credentials.Certificate(json.loads(service_account_json))
    elif credential_path:
        cred = credentials.Certificate(credential_path)
    else:
        return None

    return firebase_admin.initialize_app(cred)


def verify_firebase_token(authorization: str = Header(...)) -> dict:
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="A valid Firebase bearer token is required.")
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(status_code=401, detail="A valid Firebase bearer token is required.")

    if initialize_firebase_admin() is None:
        raise HTTPException(status_code=503, detail="Firebase Admin is not configured on the backend.")

    try:
        decoded = firebase_auth.verify_id_token(token, check_revoked=True)
    except firebase_auth.RevokedIdTokenError:
        raise HTTPException(status_code=401, detail="Your session has been revoked. Sign in again.")
    except firebase_auth.ExpiredIdTokenError:
        raise HTTPException(status_code=401, detail="Your session has expired. Sign in again.")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid Firebase authentication token.")

    return decoded
