import type {
  AuditLog,
  AuthResponse,
  CalculationType,
  Category,
  CategoryType,
  DailyAccountDetail,
  DailyAccountListResponse,
  DashboardOverview,
  User,
} from "../types/accounting";

const API_BASE = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
const TOKEN_STORAGE_KEY = "ssa_bunk_auth_token";

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setAuthToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = await response.json();
      if (typeof data?.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data?.detail)) {
        message = data.detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(", ");
      }
    } catch {
      // ignore non-JSON error bodies
    }
    throw new ApiError(message, response.status);
  }

  return response.json() as Promise<T>;
}

export const api = {
  // Auth
  login(body: { username: string; password: string }) {
    return request<AuthResponse>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  me() {
    return request<User>("/api/auth/me");
  },
  updateProfile(body: { name: string; bunk_name: string }) {
    return request<User>("/api/auth/profile", {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },
  changePassword(body: { current_password: string; new_password: string }) {
    return request<{ message: string }>("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },

  // Categories
  listCategories(includeInactive = true) {
    return request<Category[]>(`/api/categories?include_inactive=${includeInactive}`);
  },
  createCategory(body: {
    name: string;
    category_type: CategoryType;
    calculation_type: CalculationType;
    parent_category_id?: number | null;
    display_order?: number;
    is_active?: boolean;
  }) {
    return request<Category>("/api/categories", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  updateCategory(
    id: number,
    body: {
      name?: string;
      calculation_type?: CalculationType;
      display_order?: number;
      is_active?: boolean;
    }
  ) {
    return request<Category>(`/api/categories/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },
  reorderCategories(items: Array<{ id: number; display_order: number }>) {
    return request<{ message: string }>("/api/categories/reorder", {
      method: "POST",
      body: JSON.stringify({ items }),
    });
  },
  deleteCategory(id: number) {
    return request<{ message: string }>(`/api/categories/${id}`, {
      method: "DELETE",
    });
  },

  // Daily Accounts
  getDashboardSummary() {
    return request<DashboardOverview>("/api/daily-accounts/summary");
  },
  getEntryBootstrap(accountDate: string) {
    return request<{ categories: Category[]; account: DailyAccountDetail | null }>(
      `/api/daily-accounts/entry-bootstrap/${accountDate}`
    );
  },
  listDailyAccounts(params: {
    search_date?: string;
    start_date?: string;
    end_date?: string;
    limit?: number;
    offset?: number;
  } = {}) {
    const qs = new URLSearchParams();
    if (params.search_date) qs.set("search_date", params.search_date);
    if (params.start_date) qs.set("start_date", params.start_date);
    if (params.end_date) qs.set("end_date", params.end_date);
    if (params.limit !== undefined) qs.set("limit", String(params.limit));
    if (params.offset !== undefined) qs.set("offset", String(params.offset));
    const query = qs.toString();
    return request<DailyAccountListResponse>(`/api/daily-accounts${query ? `?${query}` : ""}`);
  },
  getAccountByDate(accountDate: string) {
    return request<DailyAccountDetail>(`/api/daily-accounts/by-date/${accountDate}`);
  },
  getAccountById(id: number) {
    return request<DailyAccountDetail>(`/api/daily-accounts/${id}`);
  },
  saveDailyAccount(body: {
    account_date: string;
    notes: string;
    overwrite: boolean;
    bank_cash?: number | null;
    entries: Array<{
      category_id: number | null;
      category_name: string;
      parent_category_id: number | null;
      parent_name: string | null;
      calculation_type: CalculationType;
      entry_type: CategoryType;
      quantity: number | null;
      rate: number | null;
      amount: number | null;
      display_order: number;
    }>;
  }) {
    return request<DailyAccountDetail>("/api/daily-accounts", {
      method: "POST",
      body: JSON.stringify(body),
    });
  },
  updateDailyAccount(
    id: number,
    body: {
      account_date?: string;
      notes?: string;
      bank_cash?: number | null;
      entries: Array<{
        category_id: number | null;
        category_name: string;
        parent_category_id: number | null;
        parent_name: string | null;
        calculation_type: CalculationType;
        entry_type: CategoryType;
        quantity: number | null;
        rate: number | null;
        amount: number | null;
        display_order: number;
      }>;
    }
  ) {
    return request<DailyAccountDetail>(`/api/daily-accounts/${id}`, {
      method: "PUT",
      body: JSON.stringify(body),
    });
  },
  deleteDailyAccount(id: number) {
    return request<{ message: string }>(`/api/daily-accounts/${id}`, {
      method: "DELETE",
    });
  },
  getRecentAuditLogs(limit = 30) {
    return request<AuditLog[]>(`/api/daily-accounts/audit-logs/recent?limit=${limit}`);
  },
  exportBackup() {
    return request<Record<string, unknown>>("/api/backup/export");
  },
};
