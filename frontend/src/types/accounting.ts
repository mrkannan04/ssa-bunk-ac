export type CategoryType = "income" | "expense";
export type CalculationType = "quantity_rate" | "direct_amount";

export interface User {
  id: number;
  username: string;
  name: string;
  email?: string | null;
  bunk_name: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Category {
  id: number;
  user_id: number;
  name: string;
  category_type: CategoryType;
  calculation_type: CalculationType;
  parent_category_id: number | null;
  display_order: number;
  is_active: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface DailyEntry {
  id?: number;
  daily_account_id?: number;
  category_id: number | null;
  category_name_snapshot: string;
  parent_category_id: number | null;
  parent_name_snapshot: string | null;
  calculation_type_snapshot: CalculationType;
  entry_type: CategoryType;
  quantity: number | null;
  rate: number | null;
  amount: number;
  display_order: number;
}

export interface DailyAccountSummary {
  id: number;
  user_id: number;
  account_date: string; // YYYY-MM-DD
  income_total: number;
  expense_total: number;
  final_cash: number;
  bank_cash: number;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface DailyAccountDetail extends DailyAccountSummary {
  entries: DailyEntry[];
}

export interface DailyAccountListResponse {
  items: DailyAccountSummary[];
  total: number;
}

export interface DashboardOverview {
  today_ist: string;
  latest_account: DailyAccountDetail | null;
  today_account: DailyAccountDetail | null;
  recent_accounts: DailyAccountSummary[];
  total_records: number;
  month_income_total: number;
  month_expense_total: number;
  month_net_cash: number;
}

export interface AuditLog {
  id: number;
  daily_account_id: number | null;
  account_date: string | null;
  action: string;
  description: string;
  created_at: string;
}

export interface EntryDraft {
  localId: string;
  category_id: number | null;
  category_name: string;
  parent_category_id: number | null;
  parent_name: string | null;
  calculation_type: CalculationType;
  entry_type: CategoryType;
  quantity: string;
  rate: string;
  amount: string;
  display_order: number;
}
