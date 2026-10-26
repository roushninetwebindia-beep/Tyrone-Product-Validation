import { getApiUrl } from '../../config';

export const TICKETING_TOKEN_KEY = 'tyrone_ticketing_token';

export type DailyTaskStatus = 'in_progress' | 'closed';

export type DailyTask = {
  id: number;
  user_id: number;
  user_name: string;
  user_email: string;
  task: string;
  sr_id: string | null;
  client_details: string | null;
  remarks: string;
  status: DailyTaskStatus;
  task_date: string;
  checklist_workbook_id: number | null;
  completed_checklist_items: number;
  total_checklist_items: number;
  created_at: string;
  updated_at: string;
};

export type DailyTaskChecklistItem = {
  id: number;
  sheet_name: string;
  category: string;
  subcategory: string;
  test_item: string;
  description: string;
  sort_order: number;
  is_done: boolean;
  result: 'Pass' | 'Fail' | 'Pending';
  remarks: string;
  updated_at: string | null;
};

export type DailyTaskChecklist = {
  workbook: { id: number; filename: string; uploaded_at: string };
  task: { id: number; task: string; sr_id: string | null; status: DailyTaskStatus; user_id: number };
  items: DailyTaskChecklistItem[];
};

export type DailyTaskWorkbookInfo = {
  id: number;
  filename: string;
  uploaded_at: string;
  item_count: number;
};

export type DailyTaskDraft = Pick<
  DailyTask,
  'task' | 'sr_id' | 'client_details' | 'remarks' | 'status' | 'task_date'
>;

const request = async <T,>(
  path: string,
  token: string,
  method = 'GET',
  body?: unknown
): Promise<T> => {
  const response = await fetch(`${getApiUrl()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(typeof data.detail === 'string' ? data.detail : 'The request could not be completed.') as Error & { status?: number };
    error.status = response.status;
    throw error;
  }
  return data as T;
};

export const userDailyTasksApi = {
  list: (token: string) => request<{ tasks: DailyTask[] }>('/daily-tasks', token),
  create: (token: string, body: DailyTaskDraft) =>
    request<DailyTask>('/daily-tasks', token, 'POST', body),
  update: (token: string, id: number, body: Partial<DailyTaskDraft>) =>
    request<DailyTask>(`/daily-tasks/${id}`, token, 'PATCH', body),
  checklist: (token: string, id: number) =>
    request<DailyTaskChecklist>(`/daily-tasks/${id}/checklist`, token),
  updateChecklistItem: (
    token: string,
    taskId: number,
    itemId: number,
    body: Pick<DailyTaskChecklistItem, 'is_done' | 'result' | 'remarks'>
  ) => request<{ item: DailyTaskChecklistItem; task: DailyTask }>(
    `/daily-tasks/${taskId}/checklist/${itemId}`,
    token,
    'PATCH',
    body
  ),
};

export const adminDailyTasksApi = {
  list: (token: string) =>
    request<{
      tasks: DailyTask[];
      users: Array<{ id: number; display_name: string; email: string }>;
      workbook: DailyTaskWorkbookInfo | null;
    }>('/admin/daily-tasks', token),
  checklist: (token: string, id: number) =>
    request<DailyTaskChecklist>(`/admin/daily-tasks/tasks/${id}/checklist`, token),
  create: (token: string, body: DailyTaskDraft & { user_id: number }) =>
    request<DailyTask>('/admin/daily-tasks', token, 'POST', body),
  update: (token: string, id: number, body: Partial<DailyTaskDraft> & { user_id?: number }) =>
    request<DailyTask>(`/admin/daily-tasks/${id}`, token, 'PATCH', body),
  delete: (token: string, id: number) =>
    request<{ message: string }>(`/admin/daily-tasks/${id}`, token, 'DELETE'),
  export: async (token: string, filters: { status: string; search: string }) => {
    const params = new URLSearchParams(filters);
    const response = await fetch(`${getApiUrl()}/admin/daily-tasks/export?${params}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(typeof data.detail === 'string' ? data.detail : 'Unable to export daily tasks.');
    }
    return response.blob();
  },
  uploadWorkbook: async (token: string, file: File): Promise<DailyTaskWorkbookInfo> => {
    const form = new FormData();
    form.append('file', file);
    const response = await fetch(`${getApiUrl()}/admin/daily-tasks/checklist-workbook`, {
      method: 'POST',
      headers: { Authorization: 'Bear' + 'er ' + token },
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(typeof data.detail === 'string' ? data.detail : 'Unable to upload the shared checklist.');
    }
    return data as DailyTaskWorkbookInfo;
  },
};
