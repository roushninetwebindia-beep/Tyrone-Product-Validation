import React, { useEffect, useState } from 'react';
import { api, type TicketingUser } from './api';
import './UserManagement.css';

type NewUserForm = {
  displayName: string;
  email: string;
  password: string;
  confirmPassword: string;
  role: TicketingUser['role'];
};

const EMPTY_FORM: NewUserForm = {
  displayName: '',
  email: '',
  password: '',
  confirmPassword: '',
  role: 'engineer',
};

const UserManagement: React.FC = () => {
  const [users, setUsers] = useState<TicketingUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingUser, setEditingUser] = useState<TicketingUser | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadUsers = async () => {
    try {
      setError('');
      const nextUsers = await api.ticketingUsers.list();
      setUsers(nextUsers);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to load users');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadUsers();
  }, []);

  const visibleUsers = users.filter((user) =>
    `${user.display_name} ${user.email}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!editingUser && form.password !== form.confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        const updated = await api.ticketingUsers.update(editingUser.id, {
          role: form.role,
        });
        setUsers((current) => current.map((user) => user.id === updated.id ? updated : user));
        setNotice('User role updated.');
      } else {
        await api.ticketingUsers.create({
          display_name: form.displayName.trim(),
          email: form.email.trim(),
          password: form.password,
          role: form.role,
        });
        setNotice('User account created.');
        await loadUsers();
      }
      setForm(EMPTY_FORM);
      setShowCreateForm(false);
      setEditingUser(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create user');
    } finally {
      setSaving(false);
    }
  };

  const openCreateForm = () => {
    setEditingUser(null);
    setForm(EMPTY_FORM);
    setError('');
    setShowCreateForm(true);
  };

  const openEditForm = (user: TicketingUser) => {
    setEditingUser(user);
    setForm({
      ...EMPTY_FORM,
      displayName: user.display_name,
      email: user.email,
      role: user.role,
    });
    setError('');
    setShowCreateForm(true);
  };

  const handleStatusChange = async (user: TicketingUser) => {
    const nextActive = !user.is_active;
    if (!nextActive && !window.confirm(`Deactivate ${user.display_name}'s account?`)) return;

    setError('');
    setNotice('');
    try {
      const updated = await api.ticketingUsers.setActive(user.id, nextActive);
      setUsers((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      setNotice(nextActive ? 'Account reactivated.' : 'Account deactivated.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to update account');
    }
  };

  return (
    <section className="ticket-users">
      <header className="ticket-users-header">
        <div>
          <p className="ticket-users-eyebrow">TEAM ACCESS</p>
          <h2>User Management</h2>
          <p className="ticket-users-description">Create and manage engineer accounts. Daily tasks are entered by users or assigned from the Validation dashboard.</p>
        </div>
        <div className="ticket-users-header-actions">
          <button className="ticket-users-create" type="button" onClick={openCreateForm}>
            <span aria-hidden="true">+</span> Create User
          </button>
        </div>
      </header>

      <div className="ticket-users-tools">
        <label className="ticket-users-search-label" htmlFor="ticket-user-search">Search users</label>
        <input
          id="ticket-user-search"
          className="ticket-users-search"
          type="search"
          placeholder="Name or email address"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <span className="ticket-users-total">{users.length} {users.length === 1 ? 'user' : 'users'}</span>
      </div>

      {error ? <div className="ticket-users-message error" role="alert">{error}</div> : null}
      {notice ? <div className="ticket-users-message success" role="status">{notice}</div> : null}

      <div className="ticket-users-table-wrap">
        <table className="ticket-users-table">
          <thead>
            <tr>
              <th scope="col">User</th>
              <th scope="col">Role</th>
              <th scope="col">Created</th>
              <th scope="col">Status</th>
              <th scope="col"><span className="sr-only">Account action</span></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td className="ticket-users-empty" colSpan={5}>Loading accounts...</td></tr>
            ) : visibleUsers.length ? (
              visibleUsers.map((user) => (
                <tr key={user.id}>
                  <td>
                    <div className="ticket-user-name">{user.display_name}</div>
                    <div className="ticket-user-email">{user.email}</div>
                  </td>
                  <td>{user.role === 'ticket_admin' ? 'Ticket Admin' : 'Engineer'}</td>
                  <td>{new Date(user.created_at).toLocaleDateString()}</td>
                  <td>
                    <span className={`ticket-user-status ${user.is_active ? 'active' : 'inactive'}`}>
                      {user.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="ticket-user-action-cell">
                    <button
                      type="button"
                      className="ticket-user-action"
                      onClick={() => openEditForm(user)}
                    >Manage</button>
                    <button
                      type="button"
                      className="ticket-user-action"
                      onClick={() => void handleStatusChange(user)}
                    >
                      {user.is_active ? 'Deactivate' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr><td className="ticket-users-empty" colSpan={5}>{search ? 'No matching users.' : 'No ticketing users yet.'}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {showCreateForm ? (
        <div className="ticket-user-modal-backdrop" role="presentation">
          <section className="ticket-user-modal" role="dialog" aria-modal="true" aria-labelledby="ticket-user-modal-title">
            <header className="ticket-user-modal-header">
              <div>
                <p className="ticket-users-eyebrow">NEW ACCOUNT</p>
                <h3 id="ticket-user-modal-title">{editingUser ? 'Manage user access' : 'Create user account'}</h3>
              </div>
              <button
                className="ticket-user-modal-close"
                type="button"
                aria-label="Close create user form"
                onClick={() => { setShowCreateForm(false); setEditingUser(null); setError(''); }}
              >×</button>
            </header>
            <form className="ticket-user-form" onSubmit={handleCreate}>
              {!editingUser ? (
                <>
                  <label>
                    Display name
                    <input
                      autoComplete="name"
                      maxLength={150}
                      required
                      value={form.displayName}
                      onChange={(event) => setForm({ ...form, displayName: event.target.value })}
                    />
                  </label>
                  <label>
                    Email address
                    <input
                      autoComplete="email"
                      type="email"
                      required
                      value={form.email}
                      onChange={(event) => setForm({ ...form, email: event.target.value })}
                    />
                  </label>
                  <label>
                    Password
                    <input
                      autoComplete="new-password"
                      type="password"
                      minLength={8}
                      maxLength={128}
                      required
                      value={form.password}
                      onChange={(event) => setForm({ ...form, password: event.target.value })}
                    />
                  </label>
                  <label>
                    Confirm password
                    <input
                      autoComplete="new-password"
                      type="password"
                      minLength={8}
                      maxLength={128}
                      required
                      value={form.confirmPassword}
                      onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })}
                    />
                  </label>
                </>
              ) : <p className="ticket-user-edit-identity">{editingUser.display_name} · {editingUser.email}</p>}
              <label>
                Role
                <select
                  value={form.role}
                  onChange={(event) => setForm({
                    ...form,
                    role: event.target.value as TicketingUser['role'],
                  })}
                >
                  <option value="engineer">Engineer</option>
                  <option value="ticket_admin">Ticket Admin</option>
                </select>
              </label>
              {form.role === 'engineer' ? (
                <p className="ticket-user-edit-identity">This account can add daily tasks from emailed support tickets. Admins can also assign tasks in Validation.</p>
              ) : null}
              {error ? <div className="ticket-users-message error" role="alert">{error}</div> : null}
              <footer className="ticket-user-form-actions">
                <button className="ticket-user-cancel" type="button" onClick={() => { setShowCreateForm(false); setEditingUser(null); }}>
                  Cancel
                </button>
                <button className="ticket-users-create" type="submit" disabled={saving}>
                  {saving ? 'Saving...' : editingUser ? 'Save Access' : 'Create User'}
                </button>
              </footer>
            </form>
          </section>
        </div>
      ) : null}

    </section>
  );
};

export default UserManagement;