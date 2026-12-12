"""Custom income, expense, and digital payment category management routes."""
from __future__ import annotations

from typing import Any, Dict, List
from fastapi import APIRouter, Depends, HTTPException, Query, status
import psycopg

from ..database import get_db_connection
from ..schemas import (
    CategoryCreate,
    CategoryOut,
    CategoryReorderRequest,
    CategoryUpdate,
)
from ..security import get_current_user

router = APIRouter(prefix="/api/categories", tags=["categories"])


@router.get("", response_model=List[CategoryOut])
def list_categories(
    include_inactive: bool = Query(default=True),
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> List[CategoryOut]:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            if include_inactive:
                cur.execute(
                    """
                    SELECT id, user_id, name, category_type, calculation_type,
                           parent_category_id, display_order, is_active, is_default,
                           created_at, updated_at
                    FROM categories
                    WHERE user_id = %s
                    ORDER BY category_type ASC,
                             COALESCE(parent_category_id, 0) ASC,
                             display_order ASC,
                             id ASC;
                    """,
                    (current_user["id"],),
                )
            else:
                cur.execute(
                    """
                    SELECT id, user_id, name, category_type, calculation_type,
                           parent_category_id, display_order, is_active, is_default,
                           created_at, updated_at
                    FROM categories
                    WHERE user_id = %s AND is_active = TRUE
                    ORDER BY category_type ASC,
                             COALESCE(parent_category_id, 0) ASC,
                             display_order ASC,
                             id ASC;
                    """,
                    (current_user["id"],),
                )
            rows = cur.fetchall()
    return [CategoryOut(**r) for r in rows]


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> CategoryOut:
    with get_db_connection() as conn:
        try:
            with conn.cursor() as cur:
                if payload.parent_category_id is not None:
                    cur.execute(
                        """
                        SELECT id, category_type, parent_category_id
                        FROM categories
                        WHERE id = %s AND user_id = %s;
                        """,
                        (payload.parent_category_id, current_user["id"]),
                    )
                    parent = cur.fetchone()
                    if not parent:
                        raise HTTPException(
                            status_code=status.HTTP_404_NOT_FOUND,
                            detail="Parent category not found.",
                        )
                    if parent["parent_category_id"] is not None:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Nested subcategories deeper than one level are not supported.",
                        )
                    if parent["category_type"] != payload.category_type:
                        raise HTTPException(
                            status_code=status.HTTP_400_BAD_REQUEST,
                            detail="Subcategory type must match parent category type.",
                        )

                display_order = payload.display_order
                if display_order == 0:
                    cur.execute(
                        """
                        SELECT COALESCE(MAX(display_order), 0) + 1 AS next_order
                        FROM categories
                        WHERE user_id = %s
                          AND category_type = %s
                          AND COALESCE(parent_category_id, 0) = COALESCE(%s, 0);
                        """,
                        (
                            current_user["id"],
                            payload.category_type,
                            payload.parent_category_id,
                        ),
                    )
                    order_row = cur.fetchone()
                    display_order = order_row["next_order"] if order_row else 1

                cur.execute(
                    """
                    INSERT INTO categories (
                        user_id, name, category_type, calculation_type,
                        parent_category_id, display_order, is_active, is_default
                    )
                    VALUES (%s, %s, %s, %s, %s, %s, %s, FALSE)
                    RETURNING id, user_id, name, category_type, calculation_type,
                              parent_category_id, display_order, is_active, is_default,
                              created_at, updated_at;
                    """,
                    (
                        current_user["id"],
                        payload.name,
                        payload.category_type,
                        payload.calculation_type,
                        payload.parent_category_id,
                        display_order,
                        payload.is_active,
                    ),
                )
                created = cur.fetchone()
            conn.commit()
        except psycopg.errors.UniqueViolation as exc:
            conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Category '{payload.name}' already exists in this section.",
            ) from exc

    return CategoryOut(**created)


@router.patch("/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    payload: CategoryUpdate,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> CategoryOut:
    with get_db_connection() as conn:
        try:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, user_id, name, category_type, calculation_type,
                           parent_category_id, display_order, is_active, is_default
                    FROM categories
                    WHERE id = %s AND user_id = %s;
                    """,
                    (category_id, current_user["id"]),
                )
                existing = cur.fetchone()
                if not existing:
                    raise HTTPException(
                        status_code=status.HTTP_404_NOT_FOUND,
                        detail="Category not found.",
                    )

                new_name = payload.name if payload.name is not None else existing["name"]
                new_calc = (
                    payload.calculation_type
                    if payload.calculation_type is not None
                    else existing["calculation_type"]
                )
                new_order = (
                    payload.display_order
                    if payload.display_order is not None
                    else existing["display_order"]
                )
                new_active = (
                    payload.is_active
                    if payload.is_active is not None
                    else existing["is_active"]
                )

                cur.execute(
                    """
                    UPDATE categories
                    SET name = %s,
                        calculation_type = %s,
                        display_order = %s,
                        is_active = %s,
                        updated_at = NOW()
                    WHERE id = %s AND user_id = %s
                    RETURNING id, user_id, name, category_type, calculation_type,
                              parent_category_id, display_order, is_active, is_default,
                              created_at, updated_at;
                    """,
                    (
                        new_name,
                        new_calc,
                        new_order,
                        new_active,
                        category_id,
                        current_user["id"],
                    ),
                )
                updated = cur.fetchone()
            conn.commit()
        except psycopg.errors.UniqueViolation as exc:
            conn.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"Another category named '{payload.name}' already exists here.",
            ) from exc

    return CategoryOut(**updated)


@router.post("/reorder", status_code=status.HTTP_200_OK)
def reorder_categories(
    payload: CategoryReorderRequest,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, str]:
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            for item in payload.items:
                cur.execute(
                    """
                    UPDATE categories
                    SET display_order = %s, updated_at = NOW()
                    WHERE id = %s AND user_id = %s;
                    """,
                    (item.display_order, item.id, current_user["id"]),
                )
        conn.commit()
    return {"message": "Category order updated."}


@router.delete("/{category_id}", status_code=status.HTTP_200_OK)
def delete_category(
    category_id: int,
    current_user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, str]:
    """Delete a category definition.

    Historical daily_entries keep category_name_snapshot intact via ON DELETE SET NULL.
    """
    with get_db_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, name FROM categories WHERE id = %s AND user_id = %s;",
                (category_id, current_user["id"]),
            )
            existing = cur.fetchone()
            if not existing:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Category not found.",
                )

            cur.execute(
                "DELETE FROM categories WHERE id = %s AND user_id = %s;",
                (category_id, current_user["id"]),
            )
        conn.commit()

    return {"message": f"Category '{existing['name']}' deleted. Historical records remain preserved."}
