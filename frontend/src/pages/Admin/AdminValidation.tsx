import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getAdminToken } from './api';
import {
  DAILY_TASK_CHECKLIST_RESULTS,
  adminDailyTasksApi,
  type DailyTaskChecklist,
  type DailyTask,
  type DailyTaskDraft,
  type DailyTaskDownload,
  type DailyTaskStatus,
  type DailyTaskWorkbookInfo,
} from '../Validation/dailyTasksApi';
import './AdminValidation.css';

type AdminTaskDraft = DailyTaskDraft & { user_id: number };
type ChecklistAddForm = {
  sheetName: 'Master Checklist';
  testItem: string;
  description: string;
};
type TaskActionsMenu = { taskId: number; top: number; left: number };
const normalizedChecklistResult = (result: string) =>
  DAILY_TASK_CHECKLIST_RESULTS.includes(result as typeof DAILY_TASK_CHECKLIST_RESULTS[number]) ? result : 'Pending';
const checklistResultClass = (result: string) => normalizedChecklistResult(result).toLowerCase().replace(/\s+/g, '-');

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
  const [downloadFiles, setDownloadFiles] = useState<Record<number, File | null>>({});
  const [downloadUploadingId, setDownloadUploadingId] = useState<number | null>(null);
  const [downloadSavingId, setDownloadSavingId] = useState<number | null>(null);
  const [downloadDeletingId, setDownloadDeletingId] = useState<number | null>(null);
  const [checklistAddForm, setChecklistAddForm] = useState<ChecklistAddForm | null>(null);
  const [savingChecklistAdd, setSavingChecklistAdd] = useState(false);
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
  const [taskActionsMenu, setTaskActionsMenu] = useState<TaskActionsMenu | null>(null);
  const taskActionsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!taskActionsMenu) return;
    const closeMenu = () => setTaskActionsMenu(null);
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!taskActionsMenuRef.current?.contains(event.target as Node)) closeMenu();
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMenu();
    };
    document.addEventListener('pointerdown', closeOnOutsideClick);
    document.addEventListener('keydown', closeOnEscape);
    window.addEventListener('scroll', closeMenu, true);
    window.addEventListener('resize', closeMenu);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsideClick);
      document.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('scroll', closeMenu, true);
      window.removeEventListener('resize', closeMenu);
    };
  }, [taskActionsMenu]);

  const toggleTaskActionsMenu = (taskId: number, button: HTMLButtonElement) => {
    if (taskActionsMenu?.taskId === taskId) {
      setTaskActionsMenu(null);
      return;
    }
    const rect = button.getBoundingClientRect();
    const menuWidth = 180;
    const menuHeight = 126;
    const opensAbove = rect.bottom + menuHeight + 8 > window.innerHeight;
    setTaskActionsMenu({
      taskId,
      top: opensAbove ? Math.max(8, rect.top - menuHeight - 4) : rect.bottom + 4,
      left: Math.max(8, Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 8)),
    });
  };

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
      setChecklistSheet('Master Checklist');
      setDownloadFiles({});
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load checklist progress.');
    }
  };

  const openChecklistDocument = async (
    taskId: number,
    itemId: number,
    documentId: number
  ) => {
    const token = getAdminToken();
    if (!token) {
      setError('Admin session expired. Sign in again to view checklist documents.');
      return;
    }
    const documentWindow = window.open('', '_blank');
    if (!documentWindow) {
      setError('Allow pop-ups to open checklist documents.');
      return;
    }
    documentWindow.opener = null;
    setError('');
    try {
      const file = await adminDailyTasksApi.openChecklistDocument(
        token, taskId, itemId, documentId
      );
      const url = URL.createObjectURL(file);
      documentWindow.location.href = url;
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      documentWindow.close();
      setError(cause instanceof Error ? cause.message : 'Unable to open the document.');
    }
  };

  const openAddChecklistItem = () => {
    setError('');
    setChecklistAddForm({ sheetName: 'Master Checklist', testItem: '', description: '' });
  };

  const updateDownloadDraft = (downloadId: number, updates: Partial<DailyTaskDownload>) => {
    setTaskChecklist((current) => current ? {
      ...current,
      downloads: current.downloads.map((download) =>
        download.id === downloadId ? { ...download, ...updates } : download
      ),
    } : current);
  };

  const addTaskDownload = async () => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    setError('');
    try {
      const { download } = await adminDailyTasksApi.createTaskDownload(token, taskChecklist.task.id, {
        section: '',
        title: '',
        description: '',
        version: '',
      });
      setTaskChecklist((current) => current ? { ...current, downloads: [...current.downloads, download] } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to add a download.');
    }
  };

  const saveTaskDownload = async (download: DailyTaskDownload) => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    setDownloadSavingId(download.id);
    setError('');
    try {
      const saved = await adminDailyTasksApi.updateTaskDownload(token, taskChecklist.task.id, download.id, {
        section: download.section,
        title: download.title,
        description: download.description,
        version: download.version,
      });
      updateDownloadDraft(download.id, saved.download);
      setNotice('Download details saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save download details.');
    } finally {
      setDownloadSavingId(null);
    }
  };

  const uploadTaskDownload = async (download: DailyTaskDownload) => {
    const token = getAdminToken();
    const file = downloadFiles[download.id];
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    if (!download.section.trim() || !download.title.trim()) {
      setError('Enter a section and title before uploading a file.');
      return;
    }
    if (!file) {
      setError('Choose a file to upload.');
      return;
    }
    setDownloadUploadingId(download.id);
    setError('');
    try {
      const saved = await adminDailyTasksApi.updateTaskDownload(token, taskChecklist.task.id, download.id, {
        section: download.section,
        title: download.title,
        description: download.description,
        version: download.version,
      });
      updateDownloadDraft(download.id, saved.download);
      const uploaded = await adminDailyTasksApi.uploadTaskDownload(token, taskChecklist.task.id, download.id, file);
      updateDownloadDraft(download.id, { ...saved.download, ...uploaded });
      setDownloadFiles((current) => ({ ...current, [download.id]: null }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to upload the download file.');
    } finally {
      setDownloadUploadingId(null);
    }
  };

  const openTaskDownload = async (download: DailyTaskDownload) => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to download files.');
      return;
    }
    setError('');
    try {
      const file = await adminDailyTasksApi.openTaskDownload(token, taskChecklist.task.id, download.id);
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = download.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to download the file.');
    }
  };

  const deleteTaskDownload = async (downloadId: number) => {
    const token = getAdminToken();
    if (!token || !taskChecklist) {
      setError('Admin session expired. Sign in again to manage downloads.');
      return;
    }
    setDownloadDeletingId(downloadId);
    setError('');
    try {
      await adminDailyTasksApi.deleteTaskDownload(token, taskChecklist.task.id, downloadId);
      setTaskChecklist((current) => current ? {
        ...current,
        downloads: current.downloads.filter((download) => download.id !== downloadId),
      } : current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to delete the download.');
    } finally {
      setDownloadDeletingId(null);
    }
  };

  const saveChecklistAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = getAdminToken();
    if (!token || !taskChecklist || !checklistAddForm) {
      setError('Admin session expired. Sign in again to edit the checklist.');
      return;
    }
    setSavingChecklistAdd(true);
    setError('');
    try {
      const added = await adminDailyTasksApi.addChecklistItem(token, taskChecklist.task.id, {
        sheet_name: checklistAddForm.sheetName,
        category: '',
        subcategory: '',
        test_item: checklistAddForm.testItem.trim(),
        description: checklistAddForm.description.trim(),
      });
      setTaskChecklist((current) => current ? { ...current, items: [...current.items, added.item] } : current);
      setNotice('Checklist row added to the master checklist.');
      setChecklistAddForm(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update the checklist.');
    } finally {
      setSavingChecklistAdd(false);
    }
  };

  const checklistSheets = ['Master Checklist', 'Downloads'];

  const checklistView = taskChecklist ? (() => {
    const sheetItems = taskChecklist.items.filter((item) => item.sheet_name === checklistSheet);
    return (
      <div className="admin-validation-checklist-backdrop" role="presentation">
        <section className="admin-validation-checklist-page" role="dialog" aria-modal="true" aria-labelledby="admin-checklist-title">
        <header>
          <div>
            <p className="admin-validation-eyebrow">USER CHECKLIST PROGRESS</p>
            <h2 id="admin-checklist-title">{taskChecklist.task.task}</h2>
            <p>{taskChecklist.workbook.filename} · {taskChecklist.items.filter((item) => item.is_done).length}/{taskChecklist.items.length} items completed</p>
          </div>
          <button type="button" className="admin-validation-checklist-close" aria-label="Close checklist" onClick={() => setTaskChecklist(null)}>×</button>
        </header>
        <nav className="admin-validation-sheet-tabs" aria-label="Checklist worksheets">
          {checklistSheets.map((sheet) => (
            <button type="button" key={sheet} className={checklistSheet === sheet ? 'active' : ''} onClick={() => setChecklistSheet(sheet)}>
              {sheet}
            </button>
          ))}
        </nav>
        {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
        {notice ? <div className="admin-validation-message success" role="status">{notice}</div> : null}
        <div className="admin-validation-checklist-wrap">
          {checklistSheet === 'Downloads' ? (
            <table className="admin-validation-checklist-table admin-validation-download-table">
              <thead><tr><th>Section</th><th>Title</th><th>Description</th><th>Version</th><th>Date</th><th>Size</th><th>File</th><th>Actions</th></tr></thead>
              <tbody>
                {taskChecklist.downloads.length ? taskChecklist.downloads.map((download) => (
                  <tr key={download.id}>
                    <td><input aria-label="Download section" maxLength={100} value={download.section} onChange={(event) => updateDownloadDraft(download.id, { section: event.target.value })} /></td>
                    <td><input aria-label="Download title" maxLength={200} value={download.title} onChange={(event) => updateDownloadDraft(download.id, { title: event.target.value })} /></td>
                    <td><textarea aria-label="Download description" maxLength={10000} rows={2} value={download.description} onChange={(event) => updateDownloadDraft(download.id, { description: event.target.value })} /></td>
                    <td><input aria-label="Download version" maxLength={50} value={download.version} onChange={(event) => updateDownloadDraft(download.id, { version: event.target.value })} /></td>
                    <td>{download.release_date || '—'}</td>
                    <td>{download.size || '—'}</td>
                    <td className="admin-validation-download-file">
                      <input aria-label="Choose download file" type="file" onChange={(event) => setDownloadFiles((current) => ({ ...current, [download.id]: event.target.files?.[0] || null }))} />
                      {download.filename ? <span>{download.filename}</span> : <span>No file uploaded</span>}
                    </td>
                    <td className="admin-validation-download-actions">
                      <button type="button" disabled={downloadSavingId === download.id} onClick={() => void saveTaskDownload(download)}>{downloadSavingId === download.id ? 'Saving...' : 'Save'}</button>
                      <button type="button" disabled={downloadUploadingId === download.id || !downloadFiles[download.id]} onClick={() => void uploadTaskDownload(download)}>{downloadUploadingId === download.id ? 'Uploading...' : 'Upload'}</button>
                      {download.filename ? <button type="button" onClick={() => void openTaskDownload(download)}>Download</button> : null}
                      <button type="button" className="delete" disabled={downloadDeletingId === download.id} onClick={() => void deleteTaskDownload(download.id)}>{downloadDeletingId === download.id ? 'Deleting...' : '×'}</button>
                    </td>
                  </tr>
                )) : <tr><td colSpan={8} className="admin-validation-empty">No downloads have been added to this task.</td></tr>}
              </tbody>
              <tfoot><tr><td colSpan={8}><button type="button" className="admin-validation-download-add" onClick={() => void addTaskDownload()}>+ Add Download</button></td></tr></tfoot>
            </table>
          ) : (
          <table className="admin-validation-checklist-table">
            <thead><tr><th>Validation ID</th><th>Test item</th><th>Result</th><th>Remarks</th><th>Documents</th><th>Last updated</th></tr></thead>
            <tbody>
              {sheetItems.length ? sheetItems.map((item) => (
                <tr key={item.id}>
                  <td>{item.id}</td>
                  <td><strong>{item.test_item}</strong>{item.description ? <p>{item.description}</p> : null}</td>
                  <td><span className={`admin-validation-checklist-result admin-validation-checklist-result--${checklistResultClass(item.result)}`}>{normalizedChecklistResult(item.result)}</span></td>
                  <td>{item.remarks || '—'}</td>
                  <td className="admin-validation-checklist-documents">
                    {item.documents.length ? item.documents.map((document) => (
                      <button
                        type="button"
                        key={document.id}
                        onClick={() => void openChecklistDocument(taskChecklist.task.id, item.id, document.id)}
                      >{document.filename}</button>
                    )) : '—'}
                  </td>
                  <td>{item.updated_at ? new Date(item.updated_at).toLocaleString() : '—'}</td>
                </tr>
              )) : (
                <tr><td colSpan={6} className="admin-validation-empty">No checklist items yet. Use + below to add the first row.</td></tr>
              )}
            </tbody>
            <tfoot>
              <tr><td colSpan={6}>
                <button type="button" className="admin-validation-icon-add" aria-label="Add checklist row" title="Add checklist row" onClick={openAddChecklistItem}>+</button>
              </td></tr>
            </tfoot>
          </table>
          )}
        </div>
        {checklistAddForm ? (
          <div className="admin-validation-form-backdrop" role="presentation">
            <section className="admin-validation-add-form" role="dialog" aria-modal="true" aria-labelledby="admin-checklist-add-title">
              <header>
                <h3 id="admin-checklist-add-title">Add checklist row</h3>
                <button type="button" aria-label="Close form" onClick={() => setChecklistAddForm(null)}>×</button>
              </header>
              <form onSubmit={(event) => void saveChecklistAdd(event)}>
                <label>Test item<input autoFocus required maxLength={250} value={checklistAddForm.testItem} onChange={(event) => setChecklistAddForm({ ...checklistAddForm, testItem: event.target.value })} placeholder="Enter test item" /></label>
                <label>Description<textarea rows={3} maxLength={10000} value={checklistAddForm.description} onChange={(event) => setChecklistAddForm({ ...checklistAddForm, description: event.target.value })} placeholder="Optional validation details" /></label>
                {error ? <div className="admin-validation-message error" role="alert">{error}</div> : null}
                <footer><button type="button" disabled={savingChecklistAdd} onClick={() => setChecklistAddForm(null)}>Cancel</button><button type="submit" disabled={savingChecklistAdd}>{savingChecklistAdd ? 'Saving...' : 'Save'}</button></footer>
              </form>
            </section>
          </div>
        ) : null}
        </section>
      </div>
    );
  })() : null;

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
          {/* <label className="admin-validation-upload">
            {uploadingWorkbook ? 'Uploading...' : 'Upload shared Excel'}
            <input type="file" accept=".xlsx" disabled={uploadingWorkbook} onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              void uploadWorkbook(file);
            }} />
          </label> */}
          <button type="button" className="admin-validation-add-task" disabled={!users.length} onClick={openCreate}>
            + Add Daily Task
          </button>
        </div>
      </header>
      {/* <p className="admin-validation-workbook-info">
        {workbook ? `Shared checklist: ${workbook.filename} · ${workbook.item_count} items` : 'No shared checklist uploaded yet. Upload an .xlsx file with “Test Item” in column C of its header row.'}
      </p> */}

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
                      <button
                        type="button"
                        className="admin-validation-actions-trigger"
                        aria-label={`Actions for ${task.task}`}
                        aria-haspopup="menu"
                        aria-expanded={taskActionsMenu?.taskId === task.id}
                        title="Actions"
                        onClick={(event) => toggleTaskActionsMenu(task.id, event.currentTarget)}
                      >⋮</button>
                    </td>
                  </tr>
                )) : <tr><td colSpan={8} className="admin-validation-empty">
                  {search || statusFilter !== 'all' ? 'No tasks match your filters.' : 'No daily tasks yet. Users can add emailed tickets from My Daily Tasks, or an admin can assign a task here.'}
                </td></tr>}
            </tbody>
          </table>
        </div>
      </section>

      {taskActionsMenu ? (() => {
        const task = tasks.find((entry) => entry.id === taskActionsMenu.taskId);
        if (!task) return null;
        return createPortal(
          <div
            ref={taskActionsMenuRef}
            className="admin-validation-actions-menu"
            role="menu"
            aria-label={`Actions for ${task.task}`}
            style={{ top: taskActionsMenu.top, left: taskActionsMenu.left }}
          >
            <button
              type="button"
              role="menuitem"
              disabled={!task.checklist_workbook_id}
              onClick={() => { setTaskActionsMenu(null); void openTaskChecklist(task); }}
            >View checklist</button>
            <button
              type="button"
              role="menuitem"
              onClick={() => { setTaskActionsMenu(null); openEdit(task); }}
            >Edit</button>
            <button
              type="button"
              role="menuitem"
              className="delete"
              disabled={deletingId === task.id}
              onClick={() => { setTaskActionsMenu(null); void deleteTask(task); }}
            >{deletingId === task.id ? 'Deleting...' : 'Delete'}</button>
          </div>,
          document.body
        );
      })() : null}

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
              <label>Assigned User * <span className="admin-validation-required"></span>
                <select required value={draft.user_id || ''} onChange={(event) => setDraft({ ...draft, user_id: Number(event.target.value) })}>
                  <option value="">Select an engineer</option>
                  {users.map((user) => <option key={user.id} value={user.id}>{user.display_name} · {user.email}</option>)}
                </select>
              </label>
              <label>Task *<span className="admin-validation-required"></span><input required maxLength={5000} value={draft.task} onChange={(event) => setDraft({ ...draft, task: event.target.value })} placeholder="Enter task description" /></label>
              <label>SR-ID<input maxLength={150} value={draft.sr_id || ''} onChange={(event) => setDraft({ ...draft, sr_id: event.target.value })} placeholder="Service Request ID from email" /></label>
              <label>Client Details<input maxLength={5000} value={draft.client_details || ''} onChange={(event) => setDraft({ ...draft, client_details: event.target.value })} placeholder="Enter client details" /></label>
              <label>Remarks *<span className="admin-validation-required"></span><textarea required rows={4} maxLength={10000} value={draft.remarks} onChange={(event) => setDraft({ ...draft, remarks: event.target.value })} placeholder="Enter remarks..." /></label>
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
      {checklistView}
    </section>
  );
};

export default AdminValidation;
