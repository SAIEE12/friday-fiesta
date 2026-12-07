export type Choice = "veg" | "non_veg" | "not_coming";

export interface PollCounts {
  veg: number;
  non_veg: number;
  not_coming: number;
  not_voted: number;
}

export interface PollPublic {
  id: number;
  poll_date: string;
  closes_at: string;
  status: "open" | "closed";
  counts: PollCounts;
}

export interface EmployeePublic {
  id: number;
  name: string;
  default_diet: Choice | null;
}

export interface EmployeeAdmin extends EmployeePublic {
  role: string;
  phone: string | null;
  is_active: boolean;
  created_at: string;
}

export interface Conductor {
  id: number;
  name: string;
}

export interface FunFriday {
  id: number;
  event_date: string;
  is_auto: boolean;
  is_cancelled: boolean;
  activity_name: string | null;
  activity_description: string | null;
  start_time: string;
  announced: boolean;
  conductors: Conductor[];
}

export interface PublicSettings {
  veg_photo_path: string;
  non_veg_photo_path: string;
  poll_close_time: string;
  fun_friday_start_time: string;
  enable_snack_catch: boolean;
  auto_create_day: string;
  auto_create_time: string;
  next_poll_at: string;
}

export interface LeaderboardEntry {
  rank: number;
  employee_id: number;
  employee_name: string;
  best_score: number;
}

export interface GameScoreResult {
  score: number;
  is_personal_best: boolean;
  rank: number | null;
  week_start: string;
}

export interface VoteDetail {
  employee_id: number;
  employee_name: string;
  choice: Choice;
  updated_at: string;
}

export interface PollDetails extends PollPublic {
  votes: VoteDetail[];
  non_voters: EmployeeAdmin[];
  caterer_summary: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  message: string;
  created_at: string;
  is_read: boolean;
}

export async function apiFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers || {}),
    },
    ...options,
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.detail) detail = data.detail;
    } catch {
      // ignore
    }
    throw new Error(detail);
  }
  return res.json();
}
