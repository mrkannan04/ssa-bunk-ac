"""Pydantic schemas for request validation and response serialization."""
from __future__ import annotations

from datetime import date, datetime
from decimal import Decimal
from typing import List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


# --- Auth & User Schemas ---

class UserLogin(BaseModel):
    username: str = Field(..., min_length=1, max_length=120)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("username")
    @classmethod
    def normalize_username(cls, v: str) -> str:
        return v.strip().lower()


class UserProfileUpdate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    bunk_name: str = Field(..., min_length=2, max_length=160)

    @field_validator("name", "bunk_name")
    @classmethod
    def strip_text(cls, v: str) -> str:
        return v.strip()


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1, max_length=128)
    new_password: str = Field(..., min_length=6, max_length=128)


class UserOut(BaseModel):
    id: int
    username: str
    name: str
    email: Optional[str] = None
    bunk_name: str
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Category Schemas ---

CategoryType = Literal["income", "expense"]
CalculationType = Literal["quantity_rate", "direct_amount"]


class CategoryCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    category_type: CategoryType
    calculation_type: CalculationType = "direct_amount"
    parent_category_id: Optional[int] = None
    display_order: int = 0
    is_active: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Category name cannot be empty.")
        return cleaned


class CategoryUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    calculation_type: Optional[CalculationType] = None
    display_order: Optional[int] = None
    is_active: Optional[bool] = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Category name cannot be empty.")
        return cleaned


class CategoryOrderItem(BaseModel):
    id: int
    display_order: int


class CategoryReorderRequest(BaseModel):
    items: List[CategoryOrderItem] = Field(..., min_length=1)


class CategoryOut(BaseModel):
    id: int
    user_id: int
    name: str
    category_type: CategoryType
    calculation_type: CalculationType
    parent_category_id: Optional[int] = None
    display_order: int
    is_active: bool
    is_default: bool
    created_at: datetime
    updated_at: datetime


# --- Daily Account & Entry Schemas ---

class DailyEntryInput(BaseModel):
    category_id: Optional[int] = None
    category_name: str = Field(..., min_length=1, max_length=120)
    parent_category_id: Optional[int] = None
    parent_name: Optional[str] = Field(default=None, max_length=120)
    calculation_type: CalculationType = "direct_amount"
    entry_type: CategoryType
    quantity: Optional[Decimal] = None
    rate: Optional[Decimal] = None
    amount: Optional[Decimal] = None
    display_order: int = 0

    @field_validator("category_name")
    @classmethod
    def clean_category_name(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Entry category name cannot be empty.")
        return cleaned

    @field_validator("parent_name")
    @classmethod
    def clean_parent_name(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        cleaned = v.strip()
        return cleaned or None


class DailyAccountSave(BaseModel):
    account_date: date
    notes: str = Field(default="", max_length=2000)
    overwrite: bool = False
    bank_cash: Optional[Decimal] = None
    entries: List[DailyEntryInput] = Field(default_factory=list)


class DailyAccountUpdate(BaseModel):
    account_date: Optional[date] = None
    notes: Optional[str] = Field(default=None, max_length=2000)
    bank_cash: Optional[Decimal] = None
    entries: List[DailyEntryInput] = Field(default_factory=list)


class DailyEntryOut(BaseModel):
    id: int
    daily_account_id: int
    category_id: Optional[int] = None
    category_name_snapshot: str
    parent_category_id: Optional[int] = None
    parent_name_snapshot: Optional[str] = None
    calculation_type_snapshot: CalculationType
    entry_type: CategoryType
    quantity: Optional[float] = None
    rate: Optional[float] = None
    amount: float
    display_order: int


class DailyAccountSummaryOut(BaseModel):
    id: int
    user_id: int
    account_date: date
    income_total: float
    expense_total: float
    final_cash: float
    bank_cash: float
    notes: str
    created_at: datetime
    updated_at: datetime


class DailyAccountDetailOut(DailyAccountSummaryOut):
    entries: List[DailyEntryOut] = Field(default_factory=list)


class DailyAccountListResponse(BaseModel):
    items: List[DailyAccountSummaryOut]
    total: int


class AuditLogOut(BaseModel):
    id: int
    daily_account_id: Optional[int] = None
    account_date: Optional[date] = None
    action: str
    description: str
    created_at: datetime


class DashboardOverviewOut(BaseModel):
    today_ist: date
    latest_account: Optional[DailyAccountDetailOut] = None
    today_account: Optional[DailyAccountDetailOut] = None
    recent_accounts: List[DailyAccountSummaryOut] = Field(default_factory=list)
    total_records: int
    month_income_total: float
    month_expense_total: float
    month_net_cash: float


class DailyEntryBootstrapOut(BaseModel):
    categories: List[CategoryOut] = Field(default_factory=list)
    account: Optional[DailyAccountDetailOut] = None
