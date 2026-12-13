"""Authentication and user account management routes (Login-only, no registration)."""
from __future__ import annotations

from typing import Any, Dict
from fastapi import APIRouter, Depends, HTTPException, status

from ..database import get_db_connection
from ..schemas import (
    AuthResponse,
    PasswordChangeRequest,
    UserLogin,
    UserOut,
    UserProfileUpdate,
)
from ..security import (
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from ..seed import ensure_default_ssa_user, seed_default_categories

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.post("/login", response_model=AuthResponse)
def login(payload: UserLogin) -> AuthResponse:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, COALESCE(username, '') AS username, name, email,
                       password_hash, bunk_name, created_at
                FROM users
                WHERE LOWER(TRIM(username)) = %s
                   OR LOWER(TRIM(COALESCE(email, ''))) = %s;
                """,
                (payload.username, payload.username),
            )
            user_row = cur.fetchone()

            if not user_row and payload.username == "ssa":
                ensure_default_ssa_user(conn)
                cur.execute(
                    """
                    SELECT id, COALESCE(username, '') AS username, name, email,
                           password_hash, bunk_name, created_at
                    FROM users
                    WHERE LOWER(TRIM(username)) = 'ssa';
                    """
                )
                user_row = cur.fetchone()

        if not user_row or not verify_password(payload.password, user_row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid username or password.",
            )

        seed_default_categories(conn, user_row["id"])
        conn.commit()

    token = create_access_token(user_row["id"], user_row["username"] or payload.username)
    user_out = UserOut(
        id=user_row["id"],
        username=user_row["username"],
        name=user_row["name"],
        email=user_row["email"],
        bunk_name=user_row["bunk_name"],
        created_at=user_row["created_at"],
    )
    return AuthResponse(access_token=token, user=user_out)


@router.post("/register", status_code=status.HTTP_403_FORBIDDEN)
def register_disabled() -> None:
    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Registration is disabled. Please sign in with your SSA Bunk account.",
    )


@router.get("/me", response_model=UserOut)
def get_me(current_user: Dict[str, Any] = Depends(get_current_user)) -> UserOut:
    return UserOut(**current_user)


@router.patch("/profile", response_model=UserOut)
def update_profile(
    payload: UserProfileUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> UserOut:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE users
                SET name = %s, bunk_name = %s, updated_at = NOW()
                WHERE id = %s
                RETURNING id, COALESCE(username, '') AS username, name, email, bunk_name, created_at;
                """,
                (payload.name, payload.bunk_name, current_user["id"]),
            )
            updated = cur.fetchone()
        conn.commit()

    if not updated:
        raise HTTPException(status_code=404, detail="User not found.")
    return UserOut(**updated)


@router.post("/change-password", status_code=status.HTTP_200_OK)
def change_password(
    payload: PasswordChangeRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, str]:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT password_hash FROM users WHERE id = %s;",
                (current_user["id"],),
            )
            row = cur.fetchone()
            if not row or not verify_password(payload.current_password, row["password_hash"]):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Current password is incorrect.",
                )

            new_hash = hash_password(payload.new_password)
            cur.execute(
                "UPDATE users SET password_hash = %s, updated_at = NOW() WHERE id = %s;",
                (new_hash, current_user["id"]),
            )
        conn.commit()

    return {"message": "Password updated successfully."}
