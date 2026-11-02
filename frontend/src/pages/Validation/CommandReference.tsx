import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { getApiUrl } from '../../config';
import commandReferenceData from './commandReferenceData.json';
import { getAdminToken } from '../Admin/api';
import { TICKETING_TOKEN_KEY } from './dailyTasksApi';
import './CommandReference.css';

type ReferenceRow = { id: number; values: Record<string, string> };
type ReferenceColumn = { id: number; name: string };
type ReferenceState = { columns: ReferenceColumn[]; rows: ReferenceRow[] };
type ColumnDefinition = { key: string; label: string };

const BASE_COLUMNS: ColumnDefinition[] = [
  { key: 'commandId', label: 'Command ID' },
  { key: 'area', label: 'Area' },
  { key: 'validationPurpose', label: 'Validation Purpose' },
  { key: 'tool', label: 'Tool' },
  { key: 'method', label: 'Method' },
  { key: 'command', label: 'Command / Endpoint' },
  { key: 'expectedResult', label: 'Expected Result' },
  { key: 'riskLevel', label: 'Risk Level' },
  { key: 'safetyNotes', label: 'Preconditions / Safety Notes' },
];

const getToken = (mode: 'admin' | 'user') =>
  mode === 'admin' ? getAdminToken() : window.localStorage.getItem(TICKETING_TOKEN_KEY);

const request = async <T,>(
  mode: 'admin' | 'user',
  path: string,
  method = 'GET',
  body?: unknown
): Promise<T> => {
  const token = getToken(mode);
  if (!token) throw new Error('Your session has expired. Sign in again.');
  const prefix = mode === 'admin' ? '/admin/command-reference' : '/command-reference';
  const response = await fetch(`${getApiUrl()}${prefix}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.detail === 'string' ? data.detail : 'The command reference could not be updated.');
  }
  return data as T;
};

const CommandReference: React.FC<{ mode: 'admin' | 'user' }> = ({ mode }) => {
  const [reference, setReference] = useState<ReferenceState>({ columns: [], rows: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [area, setArea] = useState('All');
  const [columnDraft, setColumnDraft] = useState('');
  const [showColumnForm, setShowColumnForm] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadReference = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setReference(await request<ReferenceState>(mode, ''));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load the command reference.');
    } finally {
      setLoading(false);
    }
  }, [mode]);

  useEffect(() => { void loadReference(); }, [loadReference]);

  const columns = useMemo(
    () => [...BASE_COLUMNS, ...reference.columns.map((column) => ({ key: column.name, label: column.name }))],
    [reference.columns]
  );
  const areas = useMemo(
    () => ['All', ...new Set(commandReferenceData.map((command) => command.area))],
    []
  );
  const filteredCommands = useMemo(() => {
    const query = search.trim().toLowerCase();
    return commandReferenceData.filter((command) => {
      const matchesArea = area === 'All' || command.area === area;
      const matchesSearch = !query || Object.values(command).some((value) => value.toLowerCase().includes(query));
      return matchesArea && matchesSearch;
    });
  }, [area, search]);

  const addColumn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = columnDraft.trim();
    if (!name) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await request<ReferenceColumn>(mode, '/columns', 'POST', { name });
      setColumnDraft('');
      setShowColumnForm(false);
      setNotice(`Column "${name}" added.`);
      await loadReference();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to add a column.');
    } finally {
      setSaving(false);
    }
  };

  const addRow = async () => {
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const values = Object.fromEntries(columns.map((column) => [column.key, '']));
      await request<ReferenceRow>(mode, '/rows', 'POST', { values });
      setNotice('Blank row added. Enter values in the new row and save each cell.');
      await loadReference();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to add a row.');
    } finally {
      setSaving(false);
    }
  };

  const saveCell = async (row: ReferenceRow, key: string, value: string) => {
    if (row.values[key] === value) return;
    setError('');
    setNotice('');
    setReference((current) => ({
      ...current,
      rows: current.rows.map((item) => item.id === row.id
        ? { ...item, values: { ...item.values, [key]: value } }
        : item),
    }));
    try {
      const updated = await request<ReferenceRow>(mode, `/rows/${row.id}`, 'PATCH', { values: { [key]: value } });
      setReference((current) => ({
        ...current,
        rows: current.rows.map((item) => item.id === updated.id ? updated : item),
      }));
      setNotice('Cell saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to save the cell.');
      await loadReference();
    }
  };

  const totalCount = filteredCommands.length + reference.rows.length;

  return (
    <section className="command-reference-page">
      <header className="command-reference-heading">
        <div>
          <p>REFERENCE</p>
          <h1>Command Reference</h1>
          {/* <span>BMC Validation Command Reference — IPMItool &amp; Redfish</span> */}
        </div>
      </header>
      {error ? <div className="command-reference-message error" role="alert">{error}</div> : null}
      {notice ? <div className="command-reference-message success" role="status">{notice}</div> : null}
      <div className="command-reference-toolbar">
        <input type="search" aria-label="Search command reference" placeholder="Search command, purpose, or tool..." value={search} onChange={(event) => setSearch(event.target.value)} />
        <select aria-label="Filter commands by area" value={area} onChange={(event) => setArea(event.target.value)}>
          {areas.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <span>{totalCount} rows · {columns.length} columns</span>
      </div>
      <div className="command-reference-grid" role="region" aria-label="Command reference spreadsheet" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th className="command-reference-row-number" scope="col">#</th>
              {columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
              <th className="command-reference-add-column-cell">
                <button
                  type="button"
                  className="command-reference-icon-add"
                  aria-label="Add command-reference column"
                  title="Add column"
                  disabled={saving}
                  onClick={() => setShowColumnForm(true)}
                >+</button>
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? <tr><td className="command-reference-empty" colSpan={columns.length + 2}>Loading command reference...</td></tr> : (
              <>
                {filteredCommands.map((command, index) => (
                  <tr key={command.commandId}>
                    <td className="command-reference-row-number">{index + 1}</td>
                    {columns.map((column) => {
                      const value = (command as Record<string, string>)[column.key] || '';
                      return <td key={column.key}>{column.key === 'riskLevel'
                        ? <span className={`command-reference-risk ${value.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{value}</span>
                        : column.key === 'command'
                          ? <code>{value}</code>
                          : value}</td>;
                    })}
                    <td className="command-reference-add-column-cell"></td>
                  </tr>
                ))}
                {reference.rows.map((row, index) => (
                  <tr key={`added-${row.id}`} className="command-reference-added-row">
                    <td className="command-reference-row-number">{filteredCommands.length + index + 1}</td>
                    {columns.map((column) => (
                      <td key={column.key}>
                        <input
                          aria-label={`Row ${filteredCommands.length + index + 1}, ${column.label}`}
                          value={row.values[column.key] || ''}
                          onChange={(event) => setReference((current) => ({
                            ...current,
                            rows: current.rows.map((item) => item.id === row.id
                              ? { ...item, values: { ...item.values, [column.key]: event.target.value } }
                              : item),
                          }))}
                          onBlur={(event) => void saveCell(row, column.key, event.target.value)}
                        />
                      </td>
                    ))}
                    <td className="command-reference-add-column-cell"></td>
                  </tr>
                ))}
                {!totalCount ? <tr><td className="command-reference-empty" colSpan={columns.length + 2}>No commands match your search or area.</td></tr> : null}
              </>
            )}
          </tbody>
          {!loading ? (
            <tfoot>
              <tr>
                <td colSpan={columns.length + 2} className="command-reference-add-row-cell">
                  <button
                    type="button"
                    className="command-reference-icon-add"
                    aria-label="Add command-reference row"
                    title="Add row"
                    disabled={saving}
                    onClick={() => void addRow()}
                  >+</button>
                </td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>
      <p className="command-reference-hint">Added rows and columns are shared with all users and admins. Changes to a cell are saved when you leave it.</p>
      {showColumnForm ? (
        <div className="command-reference-modal-backdrop" role="presentation">
          <section className="command-reference-column-dialog" role="dialog" aria-modal="true" aria-labelledby={`command-reference-column-title-${mode}`}>
            <header>
              <h2 id={`command-reference-column-title-${mode}`}>Add column</h2>
              <button type="button" aria-label="Close dialog" disabled={saving} onClick={() => { setShowColumnForm(false); setColumnDraft(''); }}>×</button>
            </header>
            <form onSubmit={(event) => void addColumn(event)}>
              <label htmlFor={`command-reference-column-name-${mode}`}>Column name</label>
              <input id={`command-reference-column-name-${mode}`} autoFocus required maxLength={100} value={columnDraft} onChange={(event) => setColumnDraft(event.target.value)} placeholder="Enter a column name" />
              <footer>
                <button type="button" disabled={saving} onClick={() => { setShowColumnForm(false); setColumnDraft(''); }}>Cancel</button>
                <button type="submit" disabled={saving}>{saving ? 'Adding...' : 'Add Column'}</button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}
    </section>
  );
};

export default CommandReference;
