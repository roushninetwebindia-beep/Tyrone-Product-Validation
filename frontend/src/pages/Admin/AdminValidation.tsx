import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getAdminToken } from './api';
import {
  adminDailyTasksApi,
  type DailyTaskChecklist,
  type DailyTask,
  type DailyTaskDraft,
  type DailyTaskStatus,
  type DailyTaskWorkbookInfo,
} from '../Validation/dailyTasksApi';
import './AdminValidation.css';

type AdminTaskDraft = DailyTaskDraft & { user_id: number };

const newTaskDraft = (userId = 0): AdminTaskDraft => {
  const now = new Date();
  return {
    task: '',
    sr_id: '',
    client_details: '',
    remarks: '',
    status: 'in_progress',
    task_date: new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    user_id: userId,
  };
};

const AdminValidation: React.FC = () => {
  const [tasks, setTasks] = useState<DailyTask[]>([]);
  const [users, setUsers] = useState<Array<{ id: number; display_name: string; email: string }>>([]);
  const [workbook, setWorkbook] = useState<DailyTaskWorkbookInfo | null>(null);
  const [uploadingWorkbook, setUploadingWorkbook] = useState(false);
  const [taskChecklist, setTaskChecklist] = useState<DailyTaskChecklist | null>(null);
  const [checklistSheet, setChecklistSheet] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DailyTaskStatus>('all');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<AdminTaskDraft | null>(null);
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  const loadTasks = useCallback(async () => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to manage daily tasks.');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await adminDailyTasksApi.list(token);
      setTasks(data.tasks);
      setUsers(data.users);
      setWorkbook(data.workbook);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load daily tasks.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadTasks(); }, [loadTasks]);

  const totals = useMemo(() => ({
    total: tasks.length,
    inProgress: tasks.filter((task) => task.status === 'in_progress').length,
    closed: tasks.filter((task) => task.status === 'closed').length,
  }), [tasks]);

  const visibleTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tasks.filter((task) => {
      const matchesStatus = statusFilter === 'all' || task.status === statusFilter;
      const matchesSearch = !query || [
        task.task, task.sr_id || '', task.user_name, task.user_email,
        task.client_details || '', task.remarks, task.task_date,
      ].some((value) => value.toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [tasks, search, statusFilter]);

  const openCreate = () => {
    setEditingTask(null);
    setDraft(newTaskDraft(users[0]?.id || 0));
    setError('');
    setNotice('');
  };

  const openEdit = (task: DailyTask) => {
    setEditingTask(task);
    setDraft({
      task: task.task,
      sr_id: task.sr_id,
      client_details: task.client_details,
      remarks: task.remarks,
      status: task.status,
      task_date: task.task_date,
      user_id: task.user_id,
    });
    setError('');
    setNotice('');
  };

  const saveTask = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = getAdminToken();
    if (!token || !draft) {
      setError('Admin session expired. Sign in again to save tasks.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const body = {
        ...draft,
        task: draft.task.trim(),
        sr_id: draft.sr_id?.trim() || null,
        client_details: draft.client_details?.trim() || null,
        remarks: draft.remarks.trim(),
      };
      const saved = editingTask
        ? await adminDailyTasksApi.update(token, editingTask.id, body)
        : await adminDailyTasksApi.create(token, body);
      setTasks((current) => editingTask
        ? current.map((task) => task.id === saved.id ? saved : task)
        : [saved, ...current]);
      setDraft(null);
      setEditingTask(null);
      setNotice(editingTask ? 'Daily task updated.' : 'Daily task assigned to the selected user.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save daily task.');
    } finally {
      setSaving(false);
    }
  };

  const deleteTask = async (task: DailyTask) => {
    if (!window.confirm(`Delete "${task.task}" for ${task.user_name}?`)) return;
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to delete tasks.');
      return;
    }
    setDeletingId(task.id);
    setError('');
    try {
      await adminDailyTasksApi.delete(token, task.id);
      setTasks((current) => current.filter((entry) => entry.id !== task.id));
      setNotice('Daily task deleted.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete daily task.');
    } finally {
      setDeletingId(null);
    }
  };

  const exportTasks = async () => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to export tasks.');
      return;
    }
    setExporting(true);
    setError('');
    try {
      const blob = await adminDailyTasksApi.export(token, { status: statusFilter, search: search.trim() });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'daily-tasks.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 0);
      setNotice('Daily tasks exported.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to export daily tasks.');
    } finally {
      setExporting(false);
    }
  };

  const uploadWorkbook = async (file?: File) => {
    if (!file) return;
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to upload the checklist.');
      return;
    }
    setUploadingWorkbook(true);
    setError('');
    setNotice('');
    try {
      const uploaded = await adminDailyTasksApi.uploadWorkbook(token, file);
      setWorkbook(uploaded);
      await loadTasks();
      setNotice(`Shared checklist uploaded: ${uploaded.filename}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to upload the checklist.');
    } finally {
      setUploadingWorkbook(false);
    }
  };

  const openTaskChecklist = async (task: DailyTask) => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to view checklist progress.');
      return;
    }
    setTaskChecklist(null);
    setError('');
    try {
      const result = await adminDailyTasksApi.checklist(token, task.id);
      setTaskChecklist(result);
      setChecklistSheet(result.items[0]?.sheet_name || '');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load checklist progress.');
    }
  };

  const checklistSheets = taskChecklist ? [...new Set(taskChecklist.items.map((item) => item.sheet_name))] : [];

  if (taskChecklist) {
    const sheetItems = taskChecklist.items.filter((item) => item.sheet_name === checklistSheet);

    return (
      <section className="admin-validation admin-validation-checklist-page" aria-labelledby="admin-checklist-title">
        <header>
          <div>
            <p className="admin-validation-eyebrow">USER CHECKLIST PROGRESS</p>
            <h2 id="admin-checklist-title">{taskChecklist.task.task}</h2>
            <p>{taskChecklist.workbook.filename} · {taskChecklist.items.filter((item) => item.is_done).length}/{taskChecklist.items.length} items completed</p>
          </div>
          <button type="button" className="admin-validation-checklist-close" onClick={() => setTaskChecklist(null)}>← Back to tasks</button>
        </header>
        <nav className="admin-validation-sheet-tabs" aria-label="Checklist worksheets">
          {checklistSheets.map((sheet) => (
            <button key={sheet} type="button" className={checklistSheet === sheet ? 'active' : ''} onClick={() => setChecklistSheet(sheet)}>
              {sheet}
            </button>
          ))}
        </nav>
        <div className="admin-validation-checklist-wrap">
          <table className="admin-validation-checklist-table">
            <thead><tr><th>Test item</th><th>Result</th><th>Done</th><th>Remarks</th><th>Last updated</th></tr></thead>
            <tbody>
              {sheetItems.length ? sheetItems.map((item) => (
                <tr key={item.id}>
                  <td><strong>{item.test_item}</strong>{item.description ? <p>{item.description}</p> : null}</td>
                  <td>{item.result}</td><td>{item.is_done ? 'Yes' : 'No'}</td><td>{item.remarks || '—'}</td>
                  <td>{item.updated_at ? new Date(item.updated_at).toLocaleString() : '—'}</td>
                </tr>
              )) : (
                <tr><td colSpan={5} className="admin-validation-empty">No checklist items in this worksheet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    );
  }

  const displayDate = (value: string) => {
    const date = value.match(/^\d{4}-\d{2}-\d{2}/)?.[0];
    return date ? new Date(`${date}T00:00:00`).toLocaleDateString() : '—';
  };

  return (
    <section className="admin-validation">
      <header className="admin-validation-hero">
        <div>
          <p className="admin-validation-eyebrow">TEAM ACTIVITY</p>
          <h2>Tasks Dashboard</h2>
          <p>Monitor daily tasks users entered from support tickets and assign tasks directly.</p>
        </div>
        <div className="admin-validation-hero-actions">
          <label className="admin-validation-upload">
            {uploadingWorkbook ? 'Uploading...' : 'Upload shared Excel'}
            <input type="file" accept=".xlsx" disabled={uploadingWorkbook} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              void uploadWorkbook(file);
            }} />
          </label>
          <button type="button" className="admin-validation-add-task" disabled={!users.length} onClick={openCreate}>
            + Add Daily Task
          </button>
        </div>
      </header>
      <p className="admin-validation-workbook-info">
        {workbook ? `Shared checklist: ${workbook.filename} · ${workbook.item_count} items` : 'No shared checklist uploaded yet. Upload an .xlsx file with “Test Item” in column C of its header row.'}
      </p>

      <div className="admin-validation-summary" aria-label="Daily task totals">
        <article><span className="admin-validation-summary-icon total" aria-hidden="true">▤</span><div><strong>{totals.total}</strong><span>Total Tasks</span></div></article>
        <article><span className="admin-validation-summary-icon progress" aria-hidden="true">◷</span><div><strong>{totals.inProgress}</strong><span>In Progress</span></div></article>
        <article><span className="admin-validation-summary-icon closed" aria-hidden="true">✓</span><div><strong>{totals.closed}</strong><span>Closed</span></div></article>
      </div>

      {/* <section className="admin-validation-workflow" aria-labelledby="admin-daily-task-workflow">
        <header>
          <div>
            <h3 id="admin-daily-task-workflow">How daily tasks work</h3>
            <p>Users log tickets they receive by email. Admins can also enter tasks for a user.</p>
          </div>
          <button type="button" disabled={!users.length} onClick={openCreate}>Assign task to a user</button>
        </header>
        <ol>
          <li><strong>User adds an emailed ticket</strong><span>Enter task, SR-ID, client details, remarks, status, and date in My Daily Tasks.</span></li>
          <li><strong>Admin assigns directly</strong><span>Use Add Daily Task and select the engineer who owns the task.</span></li>
          <li><strong>Progress stays visible here</strong><span>In Progress and Closed counts update as tasks are saved or closed by users.</span></li>
        </ol>
      </section> */}

      {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
      {notice ? <div className="admin-validation-message success" role="status">{notice}</div> : null}

      {!loading && !users.length ? (
        <div className="admin-validation-no-assignments" role="status">
          <div><strong>No active engineer accounts are available.</strong><span>Create or activate an engineer in User Management before assigning tasks.</span></div>
        </div>
      ) : null}

      <div className="admin-validation-task-toolbar">
        <label className="admin-validation-activity-search">
          <span className="sr-only">Search daily tasks</span>
          <input type="search" placeholder="Search by user, SR-ID, task, client, or remarks..." value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <label className="admin-validation-status-filter">
          <span className="sr-only">Filter tasks by status</span>
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as 'all' | DailyTaskStatus)}>
            <option value="all">All Status</option><option value="in_progress">In Progress</option><option value="closed">Closed</option>
          </select>
        </label>
        <button type="button" className="admin-validation-refresh" disabled={loading} onClick={() => void loadTasks()}>
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
        <button type="button" className="admin-validation-export" disabled={exporting || loading} onClick={() => void exportTasks()}>
          {exporting ? 'Exporting...' : 'Export XLSX'}
        </button>
      </div>

      <section className="admin-validation-activity-list" aria-labelledby="admin-daily-task-list-title">
        <header>
          <div><h3 id="admin-daily-task-list-title">All Daily Tasks</h3><p>Tasks submitted by users and tasks assigned by admins</p></div>
          <span>{visibleTasks.length} {visibleTasks.length === 1 ? 'task' : 'tasks'}</span>
        </header>
        <div className="admin-validation-activity-table-wrap">
          <table className="admin-validation-activity-table admin-daily-task-table">
            <thead><tr>
              <th scope="col">Task details</th><th scope="col">SR-ID</th><th scope="col">User</th>
              <th scope="col">Client details</th><th scope="col">Checklist</th><th scope="col">Status</th><th scope="col">Date</th><th scope="col">Actions</th>
            </tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={8} className="admin-validation-empty">Loading daily tasks...</td></tr>
                : visibleTasks.length ? visibleTasks.map((task) => (
                  <tr key={task.id}>
                    <td className="admin-validation-activity-details"><strong>{task.task}</strong><p>{task.remarks}</p></td>
                    <td>{task.sr_id || '—'}</td>
                    <td><strong>{task.user_name}</strong><span className="admin-validation-user-email">{task.user_email}</span></td>
                    <td>{task.client_details || '—'}</td>
                    <td>{task.total_checklist_items ? `${task.completed_checklist_items}/${task.total_checklist_items} done` : '—'}</td>
                    <td><span className={`admin-validation-activity-status ${task.status === 'closed' ? 'closed' : 'progress'}`}>{task.status === 'closed' ? 'Closed' : 'In progress'}</span></td>
                    <td>{displayDate(task.task_date)}</td>
                    <td className="admin-validation-activity-actions">
                      <button type="button" disabled={!task.checklist_workbook_id} onClick={() => void openTaskChecklist(task)}>View</button>
                      <button type="button" onClick={() => openEdit(task)}>Edit</button>
                      <button type="button" className="delete" disabled={deletingId === task.id} onClick={() => void deleteTask(task)}>
                        {deletingId === task.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </td>
                  </tr>
                )) : <tr><td colSpan={8} className="admin-validation-empty">
                  {search || statusFilter !== 'all' ? 'No tasks match your filters.' : 'No daily tasks yet. Users can add emailed tickets from My Daily Tasks, or an admin can assign a task here.'}
                </td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {draft ? (
        <div className="admin-validation-modal-backdrop" role="presentation">
          <section className="admin-validation-modal" role="dialog" aria-modal="true" aria-labelledby="admin-daily-task-modal-title">
            <header>
              <div><p className="admin-validation-eyebrow">{editingTask ? 'EDIT DAILY TASK' : 'ASSIGN DAILY TASK'}</p>
                <h3 id="admin-daily-task-modal-title">{editingTask ? 'Edit Daily Task' : 'Daily Task Input'}</h3>
                <p>{editingTask ? 'Update task details or change its owner.' : 'Add a task and assign it to an engineer.'}</p></div>
              <button type="button" aria-label="Close daily task form" onClick={() => { setDraft(null); setEditingTask(null); }}>×</button>
            </header>
            <form onSubmit={(event) => void saveTask(event)}>
              <label>Assigned User <span className="admin-validation-required">*</span>
                <select required value={draft.user_id || ''} onChange={(event) => setDraft({ ...draft, user_id: Number(event.target.value) })}>
                  <option value="">Select an engineer</option>
                  {users.map((user) => <option key={user.id} value={user.id}>{user.display_name} · {user.email}</option>)}
                </select>
              </label>
              <label>Task <span className="admin-validation-required">*</span><input required maxLength={5000} value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} placeholder="Enter task description" /></label>
              <label>SR-ID<input maxLength={150} value={draft.sr_id || ''} onChange={(event) => setDraft({ ...draft, sr_id: event.target.value })} placeholder="Service Request ID from email" /></label>
              <label>Client Details<input maxLength={5000} value={draft.client_details || ''} onChange={(event) => setDraft({ ...draft, client_details: event.target.value })} placeholder="Enter client details" /></label>
              <label>Remarks <span className="admin-validation-required">*</span><textarea required rows={4} maxLength={10000} value={draft.remarks} onChange={(event) => setDraft({ ...draft, remarks: event.target.value })} placeholder="Enter remarks..." /></label>
              <label>Status<select value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as DailyTaskStatus })}><option value="in_progress">In Progress</option><option value="closed">Closed</option></select></label>
              <label>Date<input required type="date" value={draft.task_date} onChange={(event) => setDraft({ ...draft, task_date: event.target.value })} /></label>
              {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
              <footer>
                <button type="button" className="cancel" onClick={() => { setDraft(null); setEditingTask(null); }}>Cancel</button>
                <button type="submit" disabled={saving || !users.length}>{saving ? 'Saving...' : editingTask ? 'Save Task' : 'Add Daily Task'}</button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}
    </section>
  );
};

export default AdminValidation;
