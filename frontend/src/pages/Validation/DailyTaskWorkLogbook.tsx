import React, { useRef, useState } from 'react';
import type { DailyTaskWorkLogEntry } from './dailyTasksApi';
import './DailyTaskWorkLogbook.css';

type Props = {
  entries: DailyTaskWorkLogEntry[];
  loading: boolean;
  error: string;
  canAdd: boolean;
  onAdd: (workDate: string, note: string, files: File[]) => Promise<void>;
  onUpdate: (
    entryId: number,
    workDate: string,
    note: string,
    files: File[],
    removeAttachmentIds: number[]
  ) => Promise<void>;
  onOpenAttachment: (entryId: number, attachmentId: number, filename: string) => void;
};

const localToday = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const formatDate = (value: string) => {
  const date = new Date(value.includes('T') ? value : `${value}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
};

const formatSize = (size: number) => size < 1024 * 1024
  ? `${Math.max(1, Math.round(size / 1024))} KB`
  : `${(size / (1024 * 1024)).toFixed(1)} MB`;

const DailyTaskWorkLogbook: React.FC<Props> = ({
  entries,
  loading,
  error,
  canAdd,
  onAdd,
  onUpdate,
  onOpenAttachment,
}) => {
  const [workDate, setWorkDate] = useState(localToday);
  const [note, setNote] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [editingEntry, setEditingEntry] = useState<{
    id: number;
    workDate: string;
    note: string;
    files: File[];
    removeAttachmentIds: number[];
  } | null>(null);
  const [savingEditId, setSavingEditId] = useState<number | null>(null);
  const [editError, setEditError] = useState('');
  const [activeTab, setActiveTab] = useState<'add' | 'history'>('history');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setSaveError('');
    try {
      await onAdd(workDate, note, files);
      setNote('');
      setFiles([]);
      setWorkDate(localToday());
      if (fileInputRef.current) fileInputRef.current.value = '';
      setActiveTab('history');
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Unable to save the work log.');
    } finally {
      setSaving(false);
    }
  };

  const saveEdit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingEntry) return;
    setSavingEditId(editingEntry.id);
    setEditError('');
    try {
      await onUpdate(
        editingEntry.id,
        editingEntry.workDate,
        editingEntry.note,
        editingEntry.files,
        editingEntry.removeAttachmentIds
      );
      setEditingEntry(null);
    } catch (cause) {
      setEditError(cause instanceof Error ? cause.message : 'Unable to update the work log.');
    } finally {
      setSavingEditId(null);
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!canAdd) return;
    const nextTab = event.key === 'ArrowRight' || event.key === 'End'
      ? 'history'
      : event.key === 'ArrowLeft' || event.key === 'Home'
        ? 'add'
        : null;
    if (!nextTab) return;
    event.preventDefault();
    setActiveTab(nextTab);
    document.getElementById(`daily-task-work-log-${nextTab}-tab`)?.focus();
  };

  return (
    <section className="daily-task-work-logbook" aria-label="Task work logbook">
      <div className="daily-task-work-log-tabs" role="tablist" aria-label="Work log views" onKeyDown={handleTabKeyDown}>
        {canAdd ? (
          <button
            type="button"
            id="daily-task-work-log-add-tab"
            className={activeTab === 'add' ? 'active' : ''}
            role="tab"
            tabIndex={activeTab === 'add' ? 0 : -1}
            aria-selected={activeTab === 'add'}
            aria-controls="daily-task-work-log-add-panel"
            onClick={() => setActiveTab('add')}
          >Add work log</button>
        ) : null}
        <button
          type="button"
          id="daily-task-work-log-history-tab"
          className={activeTab === 'history' ? 'active' : ''}
          role="tab"
          tabIndex={activeTab === 'history' ? 0 : -1}
          aria-selected={activeTab === 'history'}
          aria-controls="daily-task-work-log-history-panel"
          onClick={() => setActiveTab('history')}
        >Work history <span>{entries.length}</span></button>
      </div>
      {canAdd ? (
        <form
          id="daily-task-work-log-add-panel"
          className="daily-task-work-log-form"
          role="tabpanel"
          aria-labelledby="daily-task-work-log-add-tab"
          hidden={activeTab !== 'add'}
          onSubmit={(event) => void submit(event)}
        >
          <div className="daily-task-work-log-form-heading">
            <div>
              <span>DAILY UPDATE</span>
              <strong>Add a work log</strong>
            </div>
            <small>Log each day separately</small>
          </div>
          <label>
            Work date
            <input
              type="date"
              max={localToday()}
              required
              value={workDate}
              onChange={(event) => setWorkDate(event.target.value)}
            />
            <small>Choose the date this work was performed.</small>
          </label>
          <label>
            Progress notes
            <textarea
              rows={3}
              maxLength={10000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="Describe the work completed on this date..."
            />
          </label>
          <label className="daily-task-work-log-upload">
            <input
              ref={fileInputRef}
              className="daily-task-work-log-file-input"
              type="file"
              multiple
              accept=".txt,.sh,.log,.md,.csv,.json,.pdf,.doc,.docx,.zip,.png,.jpg,.jpeg,.gif,.webp,.bmp"
              onChange={(event) => setFiles(Array.from(event.currentTarget.files || []))}
            />
            <div className="daily-task-work-log-upload-icon" aria-hidden="true">↑</div>
            <div className="daily-task-work-log-upload-copy">
              <strong>Attach files <small>(optional)</small></strong>
              <small>PDF, Word documents, ZIP, images or text · up to 10 MB each</small>
            </div>
            <div className="daily-task-work-log-browse">Browse files</div>
          </label>
          {files.length ? (
            <ul className="daily-task-work-log-files">
              {files.map((file, index) => (
                <li key={`${file.name}-${file.lastModified}-${index}`}>
                  <span>{file.name}<small>{formatSize(file.size)}</small></span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}
                  >×</button>
                </li>
              ))}
            </ul>
          ) : null}
          {saveError ? <p className="daily-task-work-log-error" role="alert">{saveError}</p> : null}
          <button className="daily-task-work-log-submit" type="submit" disabled={saving || (!note.trim() && !files.length)}>
            <span aria-hidden="true">＋</span>
            {saving ? 'Saving...' : 'Add to logbook'}
          </button>
        </form>
      ) : null}

      <div id="daily-task-work-log-history-panel" role="tabpanel" aria-labelledby="daily-task-work-log-history-tab" hidden={activeTab !== 'history'}>
          {error ? <p className="daily-task-work-log-error" role="alert">{error}</p> : null}
          {loading ? <p className="daily-task-work-log-empty" role="status">Loading logbook...</p> : null}
          {!loading && !error && !entries.length ? (
            <p className="daily-task-work-log-empty">No work log entries yet. Add an entry for each day you work on this task.</p>
          ) : null}
          {!loading && entries.length ? <section className="daily-task-work-log-history" aria-label="Previous work log entries">
          <header>
            <div>
              <strong>Work history</strong>
              <span>Daily notes and supporting files</span>
            </div>
            <span className="daily-task-work-log-count">{entries.length} {entries.length === 1 ? 'entry' : 'entries'}</span>
          </header>
          <ol className="daily-task-work-log-list">
          {entries.map((entry) => (
            <li key={entry.id}>
              <div className="daily-task-work-log-entry-heading">
                <span className="daily-task-work-log-calendar" aria-hidden="true">▦</span>
                <div>
                  <strong>{formatDate(entry.work_date)}</strong>
                  <span>Logged by {entry.actor_name}</span>
                </div>
              </div>
              {entry.note ? <p>{entry.note}</p> : null}
              {entry.can_edit ? (
                editingEntry?.id === entry.id ? (
                  <form className="daily-task-work-log-edit-form" onSubmit={(event) => void saveEdit(event)}>
                    <label>
                      Work date
                      <input
                        type="date"
                        max={localToday()}
                        required
                        value={editingEntry.workDate}
                        onChange={(event) => setEditingEntry({ ...editingEntry, workDate: event.target.value })}
                      />
                    </label>
                    <label>
                      Progress notes
                      <textarea
                        rows={3}
                        maxLength={10000}
                        value={editingEntry.note}
                        onChange={(event) => setEditingEntry({ ...editingEntry, note: event.target.value })}
                      />
                    </label>
                    <fieldset className="daily-task-work-log-edit-attachments">
                      <legend>Current attachments</legend>
                      {entry.attachments.length ? (
                        <ul>
                          {entry.attachments.map((attachment) => {
                            const markedForRemoval = editingEntry.removeAttachmentIds.includes(attachment.id);
                            return (
                              <li key={attachment.id} className={markedForRemoval ? 'is-removed' : ''}>
                                <span>{attachment.filename}<small>{formatSize(attachment.file_size)}</small></span>
                                <button
                                  type="button"
                                  disabled={savingEditId === entry.id}
                                  onClick={() => onOpenAttachment(entry.id, attachment.id, attachment.filename)}
                                >Download</button>
                                <button
                                  type="button"
                                  disabled={savingEditId === entry.id}
                                  onClick={() => setEditingEntry({
                                    ...editingEntry,
                                    removeAttachmentIds: markedForRemoval
                                      ? editingEntry.removeAttachmentIds.filter((id) => id !== attachment.id)
                                      : [...editingEntry.removeAttachmentIds, attachment.id],
                                  })}
                                >{markedForRemoval ? 'Keep' : 'Remove'}</button>
                              </li>
                            );
                          })}
                        </ul>
                      ) : <p>No files attached to this entry.</p>}
                    </fieldset>
                    <label className="daily-task-work-log-edit-upload">
                      Add files
                      <input
                        type="file"
                        multiple
                        accept=".txt,.sh,.log,.md,.csv,.json,.pdf,.doc,.docx,.zip,.png,.jpg,.jpeg,.gif,.webp,.bmp"
                        onChange={(event) => {
                          const addedFiles = Array.from(event.currentTarget.files || []);
                          setEditingEntry({ ...editingEntry, files: [...editingEntry.files, ...addedFiles] });
                          event.currentTarget.value = '';
                        }}
                      />
                      <small>PDF, Word documents, ZIP, images or text · up to 10 MB each</small>
                    </label>
                    {editingEntry.files.length ? (
                      <ul className="daily-task-work-log-files">
                        {editingEntry.files.map((file, index) => (
                          <li key={`${file.name}-${file.lastModified}-${index}`}>
                            <span>{file.name}<small>{formatSize(file.size)}</small></span>
                            <button
                              type="button"
                              aria-label={`Remove ${file.name}`}
                              disabled={savingEditId === entry.id}
                              onClick={() => setEditingEntry({
                                ...editingEntry,
                                files: editingEntry.files.filter((_, fileIndex) => fileIndex !== index),
                              })}
                            >×</button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {editError ? <p className="daily-task-work-log-error" role="alert">{editError}</p> : null}
                    <div className="daily-task-work-log-edit-actions">
                      <button type="button" disabled={savingEditId === entry.id} onClick={() => { setEditingEntry(null); setEditError(''); }}>Cancel</button>
                      <button
                        type="submit"
                        disabled={savingEditId === entry.id || (
                          !editingEntry.note.trim()
                          && !entry.attachments.some((attachment) => !editingEntry.removeAttachmentIds.includes(attachment.id))
                          && !editingEntry.files.length
                        )}
                      >{savingEditId === entry.id ? 'Saving...' : 'Save changes'}</button>
                    </div>
                  </form>
                ) : (
                  <button
                    className="daily-task-work-log-edit-trigger"
                    type="button"
                    onClick={() => {
                      setEditingEntry({
                        id: entry.id,
                        workDate: entry.work_date.slice(0, 10),
                        note: entry.note,
                        files: [],
                        removeAttachmentIds: [],
                      });
                      setEditError('');
                    }}
                  >Edit</button>
                )
              ) : null}
              {entry.attachments.length && editingEntry?.id !== entry.id ? (
                <ul className="daily-task-work-log-attachments">
                  {entry.attachments.map((attachment) => (
                    <li key={attachment.id}>
                      <button
                        type="button"
                        onClick={() => onOpenAttachment(entry.id, attachment.id, attachment.filename)}
                      >
                        <span className="daily-task-work-log-file-icon" aria-hidden="true">
                          {attachment.filename.split('.').pop()?.toUpperCase().slice(0, 4) || 'FILE'}
                        </span>
                        <span>{attachment.filename}<small>{formatSize(attachment.file_size)}</small></span>
                        <span className="daily-task-work-log-download" aria-hidden="true">↓</span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </li>
          ))}
          </ol>
          </section> : null}
      </div>
    </section>
  );
};

export default DailyTaskWorkLogbook;
