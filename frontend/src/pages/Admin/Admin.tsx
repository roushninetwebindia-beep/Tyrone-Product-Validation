import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, clearAdminToken, getAdminToken, getApiUrl } from './api';
import UserManagement from './UserManagement';
import AdminValidation from './AdminValidation';
import CommandReference from '../Validation/CommandReference';
import DailyTaskNotifications from '../Validation/DailyTaskNotifications';
//@ts-ignore
import './Admin.css';

const IMAGE_SLOTS = [
  { key: 'front', label: 'Front', field: 'image_url' },
  { key: 'side', label: 'Side', field: 'side_image_url' },
  { key: 'top', label: 'Top', field: 'top_image_url' },
  { key: 'internal', label: 'Int', field: 'internal_image_url' },
  { key: 'io', label: 'I/O', field: 'io_image_url' },
] as const;

const PRODUCT_CATEGORIES = ['All', 'Server Boards', 'Workstation Boards', 'GPU Systems', 'Storage Servers'];

const getBadgeClass = (badge?: string | null) => {
  if (badge === 'NEW') return 'badge-new';
  if (badge === 'AI READY') return 'badge-ai';
  return 'badge-hot';
};

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const createTempId = () => `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const autoResizeTextarea = (element: HTMLTextAreaElement) => {
  element.style.height = 'auto';
  element.style.height = `${element.scrollHeight}px`;
};

const resetTextareaHeight = (element: HTMLTextAreaElement) => {
  element.style.height = '';
};

const Admin: React.FC<{ loginOnly?: boolean }> = ({ loginOnly = false }) => {
  const navigate = useNavigate();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [adminProfile, setAdminProfile] = useState<{ username: string } | null>(null);
  const [loginRole, setLoginRole] = useState<'admin' | 'user'>('admin');
  const [loginIdentifier, setLoginIdentifier] = useState('admin');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [products, setProducts] = useState<any[]>([]);
  const [activeProductId, setActiveProductId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState('info');
  const [activeAdminModule, setActiveAdminModule] = useState<'products' | 'users' | 'validation' | 'commands'>('products');
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 900);
  const [activeCategory, setActiveCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);

  const [selectedImageFiles, setSelectedImageFiles] = useState<Record<string, File | null>>({});
  const [imageUploading, setImageUploading] = useState(false);
  const [imageDeletingId, setImageDeletingId] = useState<string | null>(null);
  const [numImageFields, setNumImageFields] = useState(1);

  const [downloadUploadingId, setDownloadUploadingId] = useState<number | null>(null);
  const [downloadSelectedFiles, setDownloadSelectedFiles] = useState<Record<string, File | null>>({});

  const [fullProduct, setFullProduct] = useState<any>(null);
  const [productDraft, setProductDraft] = useState<any>(null);
  const [specsDraft, setSpecsDraft] = useState<any[]>([]);
  const [specSectionsDraft, setSpecSectionsDraft] = useState<any[]>([]);
  const [partsDraft, setPartsDraft] = useState<any[]>([]);
  const [downloadsDraft, setDownloadsDraft] = useState<any[]>([]);
  const [savedEditorSnapshot, setSavedEditorSnapshot] = useState('');

  const resolveImageUrl = (imageUrl?: string | null) => {
    if (!imageUrl) return '';
    return imageUrl.startsWith('http') ? imageUrl : `${getApiUrl()}${imageUrl}`;
  };

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const handleLogout = () => {
    clearAdminToken();
    setAdminProfile(null);
    setIsAuthenticated(false);
    setAuthChecking(false);
    setActiveProductId(null);
    setProducts([]);
    navigate('/login', { replace: true });
  };

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoggingIn(true);
    setLoginError('');

    try {
      if (loginRole === 'admin') {
        const result = await api.auth.login({ username: loginIdentifier.trim(), password: loginPassword });
        window.localStorage.setItem('tyrone_admin_token', result.token);
        setAdminProfile({ username: result.username });
        setIsAuthenticated(true);
        if (loginOnly) {
          navigate('/admin', { replace: true });
        } else {
          setLoading(true);
        }
      } else {
        const response = await fetch(`${getApiUrl()}/auth/users/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: loginIdentifier.trim(), password: loginPassword }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(typeof result.detail === 'string' ? result.detail : 'Login failed');
        }
        window.localStorage.setItem('tyrone_ticketing_token', result.token);
        navigate('/ticketing', { replace: true });
      }
      setLoginPassword('');
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Login failed');
    } finally {
      setLoggingIn(false);
      setAuthChecking(false);
    }
  };

  const buildSnapshot = (
    nextProduct: any,
    nextSpecs: any[],
    nextSections: any[],
    nextParts: any[],
    nextDownloads: any[]
  ) =>
    JSON.stringify({
      product: nextProduct || null,
      specs: nextSpecs || [],
      sections: nextSections || [],
      parts: nextParts || [],
      downloads: nextDownloads || [],
    });

  const restoreSavedSnapshot = () => {
    if (!savedEditorSnapshot) return;
    const parsed = JSON.parse(savedEditorSnapshot);
    setProductDraft(parsed.product);
    setSpecsDraft(parsed.specs);
    setSpecSectionsDraft(parsed.sections);
    setPartsDraft(parsed.parts);
    setDownloadsDraft(parsed.downloads);
  };

  const loadProducts = async () => {
    try {
      const data = await api.products.list();
      setProducts(data);
      setActiveProductId((current) => {
        if (current && data.some((item: any) => item.id === current)) return current;
        return null;
      });
    } catch (e: any) {
      if (e.status === 401) {
        handleLogout();
        return;
      }
      showToast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadFullProduct = async (id: number) => {
    try {
      const data = await api.products.full(id);
      const nextProduct = clone(data.product);
      const nextSpecs = clone(data.product.specs || []).sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0));
      const nextSections = clone(data.spec_sections || []);
      const nextParts = clone(data.parts || []);
      const nextDownloads = clone(data.downloads || []);

      setFullProduct(data);
      setProductDraft(nextProduct);
      setSpecsDraft(nextSpecs);
      setSpecSectionsDraft(nextSections);
      setPartsDraft(nextParts);
      setDownloadsDraft(nextDownloads);
      setSavedEditorSnapshot(buildSnapshot(nextProduct, nextSpecs, nextSections, nextParts, nextDownloads));

      const uploadedCount = IMAGE_SLOTS.filter((slot) => nextProduct[slot.field]).length;
      setNumImageFields(Math.max(1, uploadedCount || 1));
      setSelectedImageFiles({});
      setDownloadSelectedFiles({});
    } catch (e: any) {
      if (e.status === 401) {
        handleLogout();
        return;
      }
      showToast(e.message, 'error');
    }
  };

  useEffect(() => {
    const token = getAdminToken();
    if (!token) {
      setAuthChecking(false);
      setLoading(false);
      return;
    }

    api.auth
      .me()
      .then((profile) => {
        setAdminProfile(profile);
        setIsAuthenticated(true);
      })
      .catch(() => {
        clearAdminToken();
        setAdminProfile(null);
        setIsAuthenticated(false);
      })
      .finally(() => {
        setAuthChecking(false);
      });
  }, []);

  useEffect(() => {
    if (authChecking) return;
    if (loginOnly && isAuthenticated) {
      navigate('/admin', { replace: true });
    } else if (!loginOnly && !isAuthenticated) {
      navigate('/login', { replace: true });
    }
  }, [authChecking, isAuthenticated, loginOnly, navigate]);

  useEffect(() => {
    if (!isAuthenticated) return;
    setLoading(true);
    loadProducts();
  }, [isAuthenticated]);

  useEffect(() => {
    if (activeProductId) {
      loadFullProduct(activeProductId);
      setActiveTab('info');
      return;
    }

    setFullProduct(null);
    setProductDraft(null);
    setSpecsDraft([]);
    setSpecSectionsDraft([]);
    setPartsDraft([]);
    setDownloadsDraft([]);
    setSavedEditorSnapshot('');
  }, [activeProductId]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = activeCategory === 'All' || product.category === activeCategory;
      const matchesSearch =
        !query ||
        (product.title || '').toLowerCase().includes(query) ||
        (product.model || '').toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, products, searchQuery]);

  const categoryCounts = useMemo(
    () =>
      PRODUCT_CATEGORIES.reduce<Record<string, number>>((counts, category) => {
        counts[category] =
          category === 'All' ? products.length : products.filter((product) => product.category === category).length;
        return counts;
      }, {}),
    [products]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (!productDraft || !savedEditorSnapshot) return false;
    return buildSnapshot(productDraft, specsDraft, specSectionsDraft, partsDraft, downloadsDraft) !== savedEditorSnapshot;
  }, [downloadsDraft, partsDraft, productDraft, savedEditorSnapshot, specSectionsDraft, specsDraft]);

  const currentProduct = productDraft || fullProduct?.product;
  const hasOverviewContent = specSectionsDraft.some(
    (section: any) =>
      String(section.tab_name || '').trim().toLowerCase() === 'overview' &&
      (section.rows || []).some(
        (row: any) => String(row.label || '').trim() || String(row.value || '').trim()
      )
  );

  const handleAddProduct = async () => {
    const title = prompt('Enter product title:');
    if (!title) return;

    try {
      const result = await api.products.create({
        title,
        model: 'New Model',
        category: activeCategory !== 'All' ? activeCategory : 'Server Boards',
        description: '',
        image_url: null,
      });
      await loadProducts();
      setActiveProductId(result.id);
      showToast('Product added successfully');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDeleteProduct = async (id: number, event: React.MouseEvent) => {
    event.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this product?')) return;

    try {
      await api.products.delete(id);
      if (activeProductId === id) setActiveProductId(null);
      await loadProducts();
      showToast('Product deleted');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleUpdateProductDraft = (field: string, value: any) => {
    setProductDraft((current: any) => ({ ...(current || {}), [field]: value }));
  };

  const handleUpdateSpecDraft = (specId: string, value: string) => {
    setSpecsDraft((current) => current.map((spec) => (String(spec.id) === specId ? { ...spec, label: value } : spec)));
  };

  const handleDeleteSpecDraft = (specId: string) => {
    setSpecsDraft((current) => current.filter((spec) => String(spec.id) !== specId));
  };

  const handleAddSpecDraft = () => {
    setSpecsDraft((current) => [...current, { id: createTempId(), label: '', sort_order: current.length }]);
  };

  const handleUpdateSectionDraft = (sectionId: string, field: string, value: any) => {
    setSpecSectionsDraft((current) =>
      current.map((section) => (String(section.id) === sectionId ? { ...section, [field]: value } : section))
    );
  };

  const handleDeleteSectionDraft = (sectionId: string) => {
    setSpecSectionsDraft((current) => current.filter((section) => String(section.id) !== sectionId));
  };

  const handleAddSectionDraft = () => {
    const sectionName = prompt('Section Name:');
    const tabName = prompt('Tab Name (overview/specs):', 'specs');
    if (!sectionName || !tabName) return;

    setSpecSectionsDraft((current) => [
      ...current,
      {
        id: createTempId(),
        section_name: sectionName,
        tab_name: tabName,
        rows: [],
      },
    ]);
  };

  const handleUpdateSectionRowDraft = (sectionId: string, rowId: string, field: string, value: string) => {
    setSpecSectionsDraft((current) =>
      current.map((section) =>
        String(section.id) === sectionId
          ? {
              ...section,
              rows: section.rows.map((row: any) => (String(row.id) === rowId ? { ...row, [field]: value } : row)),
            }
          : section
      )
    );
  };

  const handleFocusAutoGrowField = (event: React.FocusEvent<HTMLTextAreaElement>) => {
    autoResizeTextarea(event.currentTarget);
  };

  const handleBlurAutoGrowField = (event: React.FocusEvent<HTMLTextAreaElement>) => {
    resetTextareaHeight(event.currentTarget);
  };

  const handleChangeAutoGrowField = (
    event: React.ChangeEvent<HTMLTextAreaElement>,
    sectionId: string,
    rowId: string,
    field: string
  ) => {
    handleUpdateSectionRowDraft(sectionId, rowId, field, event.target.value);
    autoResizeTextarea(event.currentTarget);
  };

  const handleAddSectionRowDraft = (sectionId: string) => {
    setSpecSectionsDraft((current) =>
      current.map((section) =>
        String(section.id) === sectionId
          ? {
              ...section,
              rows: [...section.rows, { id: createTempId(), label: '', value: '' }],
            }
          : section
      )
    );
  };

  const handleDeleteSectionRowDraft = (sectionId: string, rowId: string) => {
    setSpecSectionsDraft((current) =>
      current.map((section) =>
        String(section.id) === sectionId
          ? {
              ...section,
              rows: section.rows.filter((row: any) => String(row.id) !== rowId),
            }
          : section
      )
    );
  };

  const handleUpdatePartDraft = (partId: string, field: string, value: any) => {
    setPartsDraft((current) => current.map((part) => (String(part.id) === partId ? { ...part, [field]: value } : part)));
  };

  const handleDeletePartDraft = (partId: string) => {
    setPartsDraft((current) => current.filter((part) => String(part.id) !== partId));
  };

  const handleAddPartDraft = () => {
    setPartsDraft((current) => [...current, { id: createTempId(), part_number: '', description: '', included: true }]);
  };

  const handleUpdateDownloadDraft = (downloadId: string, field: string, value: any) => {
    setDownloadsDraft((current) =>
      current.map((download) => (String(download.id) === downloadId ? { ...download, [field]: value } : download))
    );
  };

  const handleDeleteDownloadDraft = (downloadId: string) => {
    setDownloadsDraft((current) => current.filter((download) => String(download.id) !== downloadId));
  };

  const handleAddDownloadDraft = () => {
    setDownloadsDraft((current) => [
      ...current,
      {
        id: createTempId(),
        section: '',
        title: '',
        description: '',
        version: '',
        is_visible: true,
        release_date: null,
        size: null,
      },
    ]);
  };

  const handleSaveProduct = async () => {
    if (!activeProductId || !productDraft || !fullProduct || !hasUnsavedChanges) return true;

    try {
      setSavingProduct(true);

      await api.products.update(activeProductId, productDraft);

      const originalSpecs = fullProduct.product.specs || [];
      for (const originalSpec of originalSpecs) {
        if (!specsDraft.some((spec) => spec.id === originalSpec.id)) {
          await api.specs.delete(originalSpec.id);
        }
      }
      for (let index = 0; index < specsDraft.length; index += 1) {
        const spec = specsDraft[index];
        const label = (spec.label || '').trim();
        if (!label) continue;

        if (String(spec.id).startsWith('tmp-')) {
          await api.specs.add(activeProductId, { label, sort_order: index });
          continue;
        }

        const originalSpec = originalSpecs.find((item: any) => item.id === spec.id);
        if (!originalSpec || originalSpec.label !== label || (originalSpec.sort_order || 0) !== index) {
          await api.specs.update(spec.id, { label, sort_order: index });
        }
      }

      const originalSections = fullProduct.spec_sections || [];
      for (const originalSection of originalSections) {
        if (!specSectionsDraft.some((section) => section.id === originalSection.id)) {
          await api.sections.delete(originalSection.id);
        }
      }
      for (const section of specSectionsDraft) {
        const sectionName = (section.section_name || '').trim();
        const tabName = (section.tab_name || '').trim() || 'specs';
        if (!sectionName) continue;

        let sectionId = section.id;
        const originalSection = originalSections.find((item: any) => item.id === section.id);

        if (String(section.id).startsWith('tmp-')) {
          const createdSection = await api.sections.add(activeProductId, {
            section_name: sectionName,
            tab_name: tabName,
          });
          sectionId = createdSection.id;
        } else if (
          !originalSection ||
          originalSection.section_name !== sectionName ||
          originalSection.tab_name !== tabName
        ) {
          await api.sections.update(section.id, {
            section_name: sectionName,
            tab_name: tabName,
          });
        }

        const originalRows = originalSection?.rows || [];
        for (const originalRow of originalRows) {
          if (!section.rows.some((row: any) => row.id === originalRow.id)) {
            await api.rows.delete(originalRow.id);
          }
        }
        for (const row of section.rows) {
          const label = (row.label || '').trim();
          const value = (row.value || '').trim();
          if (!label && !value) continue;

          if (String(row.id).startsWith('tmp-')) {
            await api.rows.add(sectionId, { label, value });
            continue;
          }

          const originalRow = originalRows.find((item: any) => item.id === row.id);
          if (!originalRow || originalRow.label !== label || originalRow.value !== value) {
            await api.rows.update(row.id, { label, value });
          }
        }
      }

      const originalParts = fullProduct.parts || [];
      for (const originalPart of originalParts) {
        if (!partsDraft.some((part) => part.id === originalPart.id)) {
          await api.parts.delete(originalPart.id);
        }
      }
      for (const part of partsDraft) {
        const partNumber = (part.part_number || '').trim();
        const description = (part.description || '').trim();
        if (!partNumber && !description) continue;

        if (String(part.id).startsWith('tmp-')) {
          await api.parts.add(activeProductId, {
            part_number: partNumber,
            description,
            included: !!part.included,
          });
          continue;
        }

        const originalPart = originalParts.find((item: any) => item.id === part.id);
        if (
          !originalPart ||
          originalPart.part_number !== partNumber ||
          originalPart.description !== description ||
          !!originalPart.included !== !!part.included
        ) {
          await api.parts.update(part.id, {
            part_number: partNumber,
            description,
            included: !!part.included,
          });
        }
      }

      const originalDownloads = fullProduct.downloads || [];
      for (const originalDownload of originalDownloads) {
        if (!downloadsDraft.some((download) => download.id === originalDownload.id)) {
          await api.downloads.delete(originalDownload.id);
        }
      }
      for (const download of downloadsDraft) {
        const section = (download.section || '').trim();
        const title = (download.title || '').trim();
        const description = (download.description || '').trim();
        const version = (download.version || '').trim();
        const isVisible = download.is_visible !== false;
        if (!section && !title && !description && !version) continue;

        if (String(download.id).startsWith('tmp-')) {
          await api.downloads.add(activeProductId, { section, title, description, version, is_visible: isVisible });
          continue;
        }

        const originalDownload = originalDownloads.find((item: any) => item.id === download.id);
        if (
          !originalDownload ||
          originalDownload.section !== section ||
          originalDownload.title !== title ||
          originalDownload.description !== description ||
          (originalDownload.version || '') !== version ||
          originalDownload.is_visible !== isVisible
        ) {
          await api.downloads.update(download.id, { section, title, description, version, is_visible: isVisible });
        }
      }

      await loadProducts();
      await loadFullProduct(activeProductId);
      showToast('Product changes saved');
      return true;
    } catch (e: any) {
      showToast(e.message, 'error');
      return false;
    } finally {
      setSavingProduct(false);
    }
  };

  const confirmBeforeLeavingEditor = async () => {
    if (!hasUnsavedChanges) return true;

    const shouldSave = window.confirm(
      'You have unsaved changes. Click OK to save them, or Cancel to discard them.'
    );

    if (shouldSave) {
      return handleSaveProduct();
    }

    restoreSavedSnapshot();
    return true;
  };

  const handleSelectModule = async (module: 'products' | 'users' | 'validation' | 'commands') => {
    if (module === activeAdminModule && !activeProductId) return;
    const canLeave = await confirmBeforeLeavingEditor();
    if (!canLeave) return;
    setActiveProductId(null);
    setActiveAdminModule(module);
    if (window.matchMedia('(max-width: 900px)').matches) setSidebarOpen(false);
  };

  const handleBackToProducts = async () => {
    const canLeave = await confirmBeforeLeavingEditor();
    if (!canLeave) return;
    setActiveProductId(null);
  };

  const handleOpenProduct = async (productId: number) => {
    if (activeProductId === productId) return;
    const canLeave = await confirmBeforeLeavingEditor();
    if (!canLeave) return;
    setActiveProductId(productId);
  };

  const handleUploadImage = async (slotKey: string) => {
    if (!activeProductId) return;

    const slot = IMAGE_SLOTS.find((item) => item.key === slotKey);
    const file = selectedImageFiles[slotKey];
    if (!slot || !file) return;

    try {
      setImageUploading(true);
      await api.products.uploadImage(activeProductId, slot.key, file);
      await loadProducts();
      await loadFullProduct(activeProductId);
      setSelectedImageFiles((current) => ({ ...current, [slotKey]: null }));
      showToast('Image uploaded successfully');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setImageUploading(false);
    }
  };

  const handleDeleteImage = async (slotKey: string) => {
    if (!activeProductId) return;
    if (!window.confirm('Are you sure you want to delete this image?')) return;

    const slot = IMAGE_SLOTS.find((item) => item.key === slotKey);
    if (!slot) return;

    try {
      setImageDeletingId(slotKey);
      await api.products.update(activeProductId, { [slot.field]: null });
      await loadProducts();
      await loadFullProduct(activeProductId);
      showToast('Image deleted successfully');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setImageDeletingId(null);
    }
  };

  const handleDownloadFileSelect = (downloadId: number | string, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    setDownloadSelectedFiles((current) => ({ ...current, [String(downloadId)]: file }));
  };

  const handleUploadDownloadFile = async (downloadId: number | string) => {
    if (String(downloadId).startsWith('tmp-')) {
      showToast('Save this download entry first before uploading a file.', 'error');
      return;
    }

    const file = downloadSelectedFiles[String(downloadId)];
    if (!file) {
      showToast('Please select a file', 'error');
      return;
    }

    try {
      setDownloadUploadingId(Number(downloadId));
      await api.downloads.uploadFile(Number(downloadId), file);
      await loadFullProduct(activeProductId!);
      setDownloadSelectedFiles((current) => ({ ...current, [String(downloadId)]: null }));
      showToast('File uploaded successfully');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setDownloadUploadingId(null);
    }
  };

  if (authChecking) {
    return (
      <div className="admin-shell">
        <div className="admin-loading">
          <div className="spin" />
          Checking Admin Access...
        </div>
      </div>
    );
  }

  if (loginOnly && isAuthenticated) {
    return <div className="admin-shell"><div className="admin-loading">Opening Admin Panel...</div></div>;
  }

  if (!isAuthenticated) {
    return (
      <div className="admin-shell admin-auth-shell">
        {loginOnly ? null : <div className="admin-loading">Redirecting to sign in...</div>}
        {loginOnly ? (
        <div className="admin-auth-card">
          <div className="admin-auth-brand">
            <div className="admin-logo-mark">TV</div>
            <div>
              <h1>{loginRole === 'admin' ? 'Tyrone Admin Login' : 'Tyrone User Login'}</h1>
              <p>{loginRole === 'admin' ? 'Sign in to open the admin panel.' : 'Sign in to access your ticketing account.'}</p>
            </div>
          </div>
          <div className="admin-auth-role-switch" role="group" aria-label="Sign-in role">
            <button
              type="button"
              className={loginRole === 'admin' ? 'active' : ''}
              aria-pressed={loginRole === 'admin'}
              onClick={() => { setLoginRole('admin'); setLoginIdentifier('admin'); setLoginPassword(''); setLoginError(''); setShowLoginPassword(false); }}
            >Admin</button>
            <button
              type="button"
              className={loginRole === 'user' ? 'active' : ''}
              aria-pressed={loginRole === 'user'}
              onClick={() => { setLoginRole('user'); setLoginIdentifier(''); setLoginPassword(''); setLoginError(''); setShowLoginPassword(false); }}
            >User</button>
          </div>
          <form className="admin-auth-form" onSubmit={handleLogin}>
            <label className="admin-auth-label">
              {loginRole === 'admin' ? 'Username' : 'Email address'}
              <input
                className="admin-auth-input"
                type={loginRole === 'admin' ? 'text' : 'email'}
                value={loginIdentifier}
                onChange={(event) => setLoginIdentifier(event.target.value)}
                autoComplete={loginRole === 'admin' ? 'username' : 'email'}
                required
              />
            </label>
            <label className="admin-auth-label">
              Password
              <span className="admin-auth-password-wrap">
                <input
                  className="admin-auth-input"
                  type={showLoginPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(event) => setLoginPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                />
                <button
                  className="admin-auth-password-toggle"
                  type="button"
                  aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showLoginPassword}
                  onClick={() => setShowLoginPassword((visible) => !visible)}
                >
                  {showLoginPassword ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8" />
                      <path d="M9.9 5.2A10.8 10.8 0 0112 5c5.2 0 9 4.5 10 7-.4 1-1.3 2.3-2.6 3.5M6.2 6.2C3.9 7.7 2.5 9.8 2 12c1 2.5 4.8 7 10 7 1.4 0 2.6-.3 3.7-.8" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z" />
                      <circle cx="12" cy="12" r="3" />
                    </svg>
                  )}
                </button>
              </span>
            </label>
            {loginError ? <div className="admin-auth-error" role="alert">{loginError}</div> : null}
            <button className="admin-auth-submit" type="submit" disabled={loggingIn}>
              {loggingIn ? 'Signing In...' : 'Login'}
            </button>
            {loginRole === 'user' ? <Link className="admin-auth-forgot" to="/forgot-password">Forgot password?</Link> : null}
          </form>
        </div>
        ) : null}
      </div>
    );
  }

  if (loading) {
    return (
      <div className="admin-shell">
        <div className="admin-loading">
          <div className="spin" />
          Loading Admin Panel...
        </div>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <header className="admin-header">
        <button
          type="button"
          className="admin-sidebar-toggle"
          aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
          aria-expanded={sidebarOpen}
          aria-controls="admin-navigation"
          onClick={() => setSidebarOpen((open) => !open)}
        >
          <span></span><span></span><span></span>
        </button>
        <div className="admin-header-brand">
          <div className="admin-logo-mark">TV</div>
          <h1>
            Tyrone Admin <span>V1.0</span>
          </h1>
        </div>
        <div className="admin-header-right">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            {/* <div className="admin-status-dot" /> */}
            {/* <span className="admin-status-text">Backend Connected</span> */}
          </div>
          <DailyTaskNotifications
            audience="admin"
            token={getAdminToken()}
            viewerKey={adminProfile?.username || 'admin'}
            onSelectTask={() => { void handleSelectModule('validation'); }}
          />
          <details className="admin-profile-menu">
            <summary className="admin-profile-trigger" aria-label="Open admin profile">
              <span className="admin-profile-avatar">{adminProfile?.username.slice(0, 1).toUpperCase() || 'A'}</span>
              <span>{adminProfile?.username || 'Admin'}</span>
              <span className="admin-profile-chevron" aria-hidden="true"></span>
            </summary>
            <div className="admin-profile-panel">
              <p className="admin-profile-eyebrow">PROFILE</p>
              <strong>{adminProfile?.username || 'Admin'}</strong>
              <span>Administrator</span>
              <button type="button" onClick={handleLogout}>Log out</button>
            </div>
          </details>
          <a href="/" target="_blank" rel="noreferrer" className="admin-view-btn">
            View Site →
          </a>
        </div>
      </header>

      <div className={`admin-body ${sidebarOpen ? 'sidebar-open' : 'sidebar-closed'}`}>
        <aside className={`admin-sidebar ${sidebarOpen ? 'is-open' : 'is-closed'}`} id="admin-navigation" aria-hidden={!sidebarOpen}>
          <div className="sidebar-top">
            <div className="sidebar-title-text">Modules</div>
          </div>
          <div className="sidebar-list sidebar-module-list">
            <button
              type="button"
              className={`sidebar-module-btn ${activeAdminModule === 'products' ? 'active' : ''}`}
              onClick={() => handleSelectModule('products')}
            >
              <span>All Products</span>
              <span className="sidebar-category-count">{products.length}</span>
            </button>
            <button
              type="button"
              className={`sidebar-module-btn ${activeAdminModule === 'users' ? 'active' : ''}`}
              onClick={() => handleSelectModule('users')}
            >
              <span>User Management</span>
            </button>
            <button
              type="button"
              className={`sidebar-module-btn ${activeAdminModule === 'validation' ? 'active' : ''}`}
              onClick={() => handleSelectModule('validation')}
            >
              <span>Validation</span>
            </button>
            <button
              type="button"
              className={`sidebar-module-btn ${activeAdminModule === 'commands' ? 'active' : ''}`}
              onClick={() => handleSelectModule('commands')}
            >
              <span>Command Reference</span> 
            </button>
          </div>
        </aside>

        <main className="admin-main">
          {activeAdminModule === 'users' ? (
            <UserManagement />
          ) : null}
          {activeAdminModule === 'validation' ? <AdminValidation /> : null}
          {activeAdminModule === 'commands' ? <CommandReference mode="admin" /> : null}
          {activeAdminModule === 'products' && !activeProductId ? (
            <section className="catalog-panel catalog-panel-full">
              <nav className="catalog-category-nav" aria-label="Filter products by category">
                {PRODUCT_CATEGORIES.map((category) => (  
                  <button
                    key={category}
                    type="button"
                    className={`catalog-category-btn ${activeCategory === category ? 'active' : ''}`}
                    onClick={() => setActiveCategory(category)}
                  >
                    <span>{category}</span>
                    <span className="catalog-category-count">{categoryCounts[category] ?? 0}</span>
                  </button>
                ))}
              </nav>
              <div className="catalog-toolbar">
                <div className="catalog-toolbar-copy">
                  <h2>Products</h2>
                  <p>Select a product card to open its edit details.</p>
                </div>
                <div className="catalog-toolbar-actions">
                  <input
                    type="text"
                    className="sidebar-search catalog-search"
                    placeholder="Search products..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                  <button className="sidebar-add-btn catalog-add-btn" type="button" onClick={handleAddProduct}>
                    + Add Product
                  </button>
                </div>
              </div>

              <div className="catalog-grid">
                {filteredProducts.map((product) => (
                  <button
                    key={product.id}
                    type="button"
                    className="catalog-card"
                    onClick={() => handleOpenProduct(product.id)}
                  >
                    <div className="catalog-card-top">
                      <div className="catalog-card-copy">
                        <div className="catalog-card-title">{product.title}</div>
                        <div className="catalog-card-category">{product.category}</div>
                      </div>
                      <button
                        type="button"
                        className="sidebar-item-delete"
                        onClick={(e) => handleDeleteProduct(product.id, e)}
                      >
                        ×
                      </button>
                    </div>
                    {product.badge && (
                      <div className={`sidebar-item-badge ${getBadgeClass(product.badge)}`}>{product.badge}</div>
                    )}
                    <div className="catalog-card-model">Model: {product.model}</div>
                  </button>
                ))}
                {filteredProducts.length === 0 && (
                  <div className="catalog-empty">No products found for this board type.</div>
                )}
              </div>
            </section>
          ) : null}
        </main>
      </div>

      {activeProductId && fullProduct && currentProduct ? (
        <div className="editor-page-shell">
          <div className="editor-page">
            <div className="editor-header">
              <div className="editor-header-left">
                <button type="button" className="editor-back-btn" onClick={handleBackToProducts}>
                  ← Back to Products
                </button>
                <h2>{currentProduct.title || fullProduct.product.title}</h2>
                <div className="editor-subtitle">
                  ID: {fullProduct.product.id} | SKU: {currentProduct.sku || fullProduct.product.sku || 'N/A'}
                </div>
              </div>
              <button
                type="button"
                className="editor-save-all"
                onClick={handleSaveProduct}
                disabled={!hasUnsavedChanges || savingProduct}
              >
                {savingProduct ? 'Saving...' : hasUnsavedChanges ? 'Save Changes' : 'Saved'}
              </button>
            </div>

            <div className="editor-tabs">
              <button className={`editor-tab ${activeTab === 'info' ? 'active' : ''}`} onClick={() => setActiveTab('info')}>
                Card Info
              </button>
              <button className={`editor-tab ${activeTab === 'specs' ? 'active' : ''}`} onClick={() => setActiveTab('specs')}>
                Spec Sections
              </button>
              <button className={`editor-tab ${activeTab === 'parts' ? 'active' : ''}`} onClick={() => setActiveTab('parts')}>
                Parts List
              </button>
              <button
                className={`editor-tab ${activeTab === 'downloads' ? 'active' : ''}`}
                onClick={() => setActiveTab('downloads')}
              >
                Downloads
              </button>
            </div>

            <div className="editor-content">
              {activeTab === 'info' && (
                <div className="form-section">
                  <div className="form-section-title">General Information</div>
                  <div className="form-grid">
                    <div className="form-group">
                      <label className="form-label">Title</label>
                      <input
                        className="form-input"
                        value={currentProduct.title || ''}
                        onChange={(e) => handleUpdateProductDraft('title', e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Model</label>
                      <input
                        className="form-input"
                        value={currentProduct.model || ''}
                        onChange={(e) => handleUpdateProductDraft('model', e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Category</label>
                      <select
                        className="form-select"
                        value={currentProduct.category || 'Server Boards'}
                        onChange={(e) => handleUpdateProductDraft('category', e.target.value)}
                      >
                        <option value="Server Boards">Server Boards</option>
                        <option value="Workstation Boards">Workstation Boards</option>
                        <option value="GPU Systems">GPU Systems</option>
                        <option value="Storage Servers">Storage Servers</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Badge</label>
                      <select
                        className="form-select"
                        value={currentProduct.badge || ''}
                        onChange={(e) => handleUpdateProductDraft('badge', e.target.value || null)}
                      >
                        <option value="">None</option>
                        <option value="NEW">NEW</option>
                        <option value="AI READY">AI READY</option>
                        <option value="BESTSELLER">BESTSELLER</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Eyebrow</label>
                      <input
                        className="form-input"
                        value={currentProduct.eyebrow || ''}
                        onChange={(e) => handleUpdateProductDraft('eyebrow', e.target.value || null)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Subtitle</label>
                      <input
                        className="form-input"
                        value={currentProduct.subtitle || ''}
                        onChange={(e) => handleUpdateProductDraft('subtitle', e.target.value || null)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Featured</label>
                      <select
                        className="form-select"
                        value={currentProduct.featured ? 'yes' : 'no'}
                        onChange={(e) => handleUpdateProductDraft('featured', e.target.value === 'yes')}
                      >
                        <option value="no">No</option>
                        <option value="yes">Yes</option>
                      </select>
                    </div>
                    <div className="form-group span-2">
                      <label className="form-label">Description</label>
                      <textarea
                        className="form-textarea"
                        value={currentProduct.description || ''}
                        onChange={(e) => handleUpdateProductDraft('description', e.target.value)}
                      />
                    </div>
                    <div className="form-group span-2">
                      <label className="form-label">Product Images</label>
                      <div className="image-slot-grid">
                        {IMAGE_SLOTS.slice(0, numImageFields).map((slot) => {
                          const currentUrl = currentProduct[slot.field] || fullProduct.product[slot.field];
                          const selectedFile = selectedImageFiles[slot.key];

                          return (
                            <div key={slot.key} className="image-slot-card">
                              <div className="image-slot-head">
                                <span>{slot.label}</span>
                                <div className="image-slot-actions">
                                  {currentUrl ? (
                                    <a
                                      className="btn btn-secondary btn-sm"
                                      href={resolveImageUrl(currentUrl)}
                                      target="_blank"
                                      rel="noreferrer"
                                    >
                                      Preview
                                    </a>
                                  ) : (
                                    <span className="image-slot-status">No image</span>
                                  )}
                                  {currentUrl && (
                                    <button
                                      className="btn btn-danger btn-icon btn-xs"
                                      type="button"
                                      onClick={() => handleDeleteImage(slot.key)}
                                      disabled={imageDeletingId === slot.key}
                                    >
                                      {imageDeletingId === slot.key ? '...' : '×'}
                                    </button>
                                  )}
                                </div>
                              </div>
                              <input
                                className="form-input"
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                  setSelectedImageFiles((state) => ({
                                    ...state,
                                    [slot.key]: e.target.files?.[0] || null,
                                  }))
                                }
                              />
                              <div className="form-help-row">
                                <span className="form-help-text">
                                  {selectedFile ? `Selected: ${selectedFile.name}` : 'Choose a local file'}
                                </span>
                                <button
                                  className="btn btn-secondary btn-sm"
                                  type="button"
                                  onClick={() => handleUploadImage(slot.key)}
                                  disabled={imageUploading}
                                >
                                  {imageUploading ? 'Uploading...' : 'Upload'}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {numImageFields < IMAGE_SLOTS.length && (
                        <button
                          className="btn btn-primary btn-sm"
                          type="button"
                          style={{ marginTop: '12px' }}
                          onClick={() => setNumImageFields((current) => current + 1)}
                        >
                          + Add Image
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="form-section-title" style={{ marginTop: '20px' }}>
                    Identifiers
                  </div>
                  <div className="form-grid cols-3">
                    <div className="form-group">
                      <label className="form-label">SKU</label>
                      <input
                        className="form-input"
                        value={currentProduct.sku || ''}
                        onChange={(e) => handleUpdateProductDraft('sku', e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">MPN</label>
                      <input
                        className="form-input"
                        value={currentProduct.mpn || ''}
                        onChange={(e) => handleUpdateProductDraft('mpn', e.target.value)}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">EAN</label>
                      <input
                        className="form-input"
                        value={currentProduct.ean || ''}
                        onChange={(e) => handleUpdateProductDraft('ean', e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="form-section-title" style={{ marginTop: '20px' }}>
                    Key Features (Product Specs)
                  </div>
                  <p style={{ fontSize: '13px', color: 'var(--text-mid)', marginBottom: '16px' }}>
                    These specs appear as chips on the product card in this order.
                  </p>
                  <table className="inline-table" style={{ width: '100%' }}>
                    <thead>
                      <tr>
                        <th>Spec Label</th>
                        <th style={{ width: '80px' }}>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {specsDraft.map((spec: any) => (
                        <tr key={spec.id}>
                          <td>
                            <input
                              className="form-input"
                              value={spec.label || ''}
                              onChange={(e) => handleUpdateSpecDraft(String(spec.id), e.target.value)}
                            />
                          </td>
                          <td>
                            <button
                              className="btn btn-danger btn-icon"
                              type="button"
                              onClick={() => handleDeleteSpecDraft(String(spec.id))}
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    style={{ marginTop: '12px' }}
                    onClick={handleAddSpecDraft}
                  >
                    + Add Spec
                  </button>
                </div>
              )}

              {activeTab === 'specs' && (
                <div className="form-section">
                  <div className="form-section-title">Specification Sections</div>
                  <div className="form-toggle-row overview-visibility-toggle">
                    <div className="form-toggle-copy">
                      <span className="form-toggle-label">Show Overview</span>
                      <span className="form-toggle-help">
                        {hasOverviewContent
                          ? 'Controls whether the Overview tab is visible on the product page.'
                          : 'Add at least one Overview row before this tab can appear publicly.'}
                      </span>
                    </div>
                    <label className="toggle-switch">
                      <input
                        type="checkbox"
                        checked={currentProduct.show_overview !== false}
                        onChange={(e) => handleUpdateProductDraft('show_overview', e.target.checked)}
                        aria-label="Show Overview on the product page"
                      />
                      <span className="toggle-slider" />
                    </label>
                  </div>
                  <p style={{ fontSize: '13px', color: 'var(--text-mid)', marginBottom: '16px' }}>
                    Manage sections and rows for the Specifications page.
                  </p>

                  {specSectionsDraft.map((section: any) => (
                    <div key={section.id} className="spec-section-block">
                      <div className="spec-section-head">
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 220px', gap: '12px', flex: 1 }}>
                          <input
                            className="form-input"
                            placeholder="Section name"
                            value={section.section_name || ''}
                            onChange={(e) => handleUpdateSectionDraft(String(section.id), 'section_name', e.target.value)}
                          />
                          <input
                            className="form-input"
                            placeholder="Tab name"
                            value={section.tab_name || ''}
                            onChange={(e) => handleUpdateSectionDraft(String(section.id), 'tab_name', e.target.value)}
                          />
                        </div>
                        <button
                          className="btn btn-danger btn-sm"
                          type="button"
                          onClick={() => handleDeleteSectionDraft(String(section.id))}
                        >
                          Delete Section
                        </button>
                      </div>

                      <div className="spec-section-body">
                        <table className="inline-table">
                          <thead>
                            <tr>
                              <th>Label</th>
                              <th>Value</th>
                              <th style={{ width: '50px' }} />
                            </tr>
                          </thead>
                          <tbody>
                            {section.rows.map((row: any) => (
                              <tr key={row.id}>
                                <td>
                                  <textarea
                                    className="form-input spec-row-textarea"
                                    rows={1}
                                    value={row.label || ''}
                                    onFocus={handleFocusAutoGrowField}
                                    onBlur={handleBlurAutoGrowField}
                                    onChange={(e) => handleChangeAutoGrowField(e, String(section.id), String(row.id), 'label')}
                                  />
                                </td>
                                <td>
                                  <textarea
                                    className="form-input spec-row-textarea"
                                    rows={1}
                                    value={row.value || ''}
                                    onFocus={handleFocusAutoGrowField}
                                    onBlur={handleBlurAutoGrowField}
                                    onChange={(e) => handleChangeAutoGrowField(e, String(section.id), String(row.id), 'value')}
                                  />
                                </td>
                                <td>
                                  <button
                                    className="btn btn-danger btn-icon"
                                    type="button"
                                    onClick={() => handleDeleteSectionRowDraft(String(section.id), String(row.id))}
                                  >
                                    ×
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <button
                          className="btn btn-secondary btn-sm"
                          type="button"
                          style={{ marginTop: '12px' }}
                          onClick={() => handleAddSectionRowDraft(String(section.id))}
                        >
                          + Add Row
                        </button>
                      </div>
                    </div>
                  ))}

                  <button className="btn btn-primary" type="button" onClick={handleAddSectionDraft}>
                    + Add Section
                  </button>
                </div>
              )}

              {activeTab === 'parts' && (
                <div className="form-section">
                  <div className="form-section-title">Parts List</div>
                  <p style={{ fontSize: '13px', color: 'var(--text-mid)', marginBottom: '16px' }}>
                    Manage the list of parts and their included status.
                  </p>
                  <table className="inline-table">
                    <thead>
                      <tr>
                        <th>Part No.</th>
                        <th>Description</th>
                        <th style={{ width: '80px', textAlign: 'center' }}>Included</th>
                        <th style={{ width: '40px' }} />
                      </tr>
                    </thead>
                    <tbody>
                      {partsDraft.map((part: any) => (
                        <tr key={part.id}>
                          <td>
                            <input
                              className="form-input"
                              value={part.part_number || ''}
                              onChange={(e) => handleUpdatePartDraft(String(part.id), 'part_number', e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              value={part.description || ''}
                              onChange={(e) => handleUpdatePartDraft(String(part.id), 'description', e.target.value)}
                            />
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={!!part.included}
                              onChange={(e) => handleUpdatePartDraft(String(part.id), 'included', e.target.checked)}
                            />
                          </td>
                          <td>
                            <button
                              className="btn btn-danger btn-icon"
                              type="button"
                              onClick={() => handleDeletePartDraft(String(part.id))}
                            >
                              ×
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    style={{ marginTop: '12px' }}
                    onClick={handleAddPartDraft}
                  >
                    + Add Part
                  </button>
                </div>
              )}

              {activeTab === 'downloads' && (
                <div className="form-section">
                  <div className="form-section-title">Downloads & Resources</div>
                  <div className="downloads-admin-intro">
                    <div>
                      <p className="downloads-admin-copy">
                        Manage product downloads like manuals, BIOS, and drivers.
                      </p>
                      <span className="downloads-admin-note">
                        Hidden files stay editable here but disappear from the public product page.
                      </span>
                    </div>
                  </div>
                  <div className="downloads-table-wrap">
                  <table className="inline-table downloads-inline-table">
                    <thead>
                      <tr>
                        <th style={{ width: '110px' }}>Status</th>
                        <th style={{ width: '120px' }}>Section</th>
                        <th style={{ width: '180px' }}>Title</th>
                        <th>Description</th>
                        <th style={{ width: '110px' }}>Version</th>
                        <th style={{ width: '100px' }}>Date</th>
                        <th style={{ width: '80px' }}>Size</th>
                        <th style={{ width: '190px' }} />
                      </tr>
                    </thead>
                    <tbody>
                      {downloadsDraft.map((download: any) => (
                        <tr
                          key={download.id}
                          className={download.is_visible === false ? 'download-row-hidden' : 'download-row-live'}
                        >
                          <td>
                            <div className="download-status-cell">
                              <select
                                className="form-input"
                                value={download.is_visible === false ? 'hidden' : 'visible'}
                                onChange={(e) =>
                                  handleUpdateDownloadDraft(
                                    String(download.id),
                                    'is_visible',
                                    e.target.value === 'visible'
                                  )
                                }
                              >
                                <option value="visible">Visible</option>
                                <option value="hidden">Hidden</option>
                              </select>
                              <span
                                className={`download-visibility-badge ${
                                  download.is_visible === false ? 'is-hidden' : 'is-live'
                                }`}
                              >
                                {download.is_visible === false ? 'Hidden on site' : 'Live on site'}
                              </span>
                            </div>
                          </td>
                          <td>
                            <input
                              className="form-input"
                              value={download.section || ''}
                              onChange={(e) =>
                                handleUpdateDownloadDraft(String(download.id), 'section', e.target.value)
                              }
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              value={download.title || ''}
                              onChange={(e) =>
                                handleUpdateDownloadDraft(String(download.id), 'title', e.target.value)
                              }
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              value={download.description || ''}
                              onChange={(e) =>
                                handleUpdateDownloadDraft(String(download.id), 'description', e.target.value)
                              }
                            />
                          </td>
                          <td>
                            <input
                              className="form-input"
                              value={download.version || ''}
                              onChange={(e) =>
                                handleUpdateDownloadDraft(String(download.id), 'version', e.target.value)
                              }
                            />
                          </td>
                          <td style={{ fontSize: '12px', color: 'var(--text-mid)' }}>
                            {download.release_date || '-'}
                          </td>
                          <td style={{ fontSize: '12px', color: 'var(--text-mid)' }}>{download.size || '-'}</td>
                          <td>
                            <div className="download-actions-row">
                              <input
                                type="file"
                                id={`dl-file-input-${download.id}`}
                                style={{ display: 'none' }}
                                onChange={(e) => handleDownloadFileSelect(download.id, e)}
                              />
                              <button
                                className="btn btn-secondary btn-sm"
                                type="button"
                                onClick={() => document.getElementById(`dl-file-input-${download.id}`)?.click()}
                                disabled={
                                  String(download.id).startsWith('tmp-') ||
                                  downloadUploadingId === Number(download.id)
                                }
                              >
                                {String(download.id).startsWith('tmp-') ? 'Save first' : 'Choose'}
                              </button>
                              <button
                                className={`btn btn-primary btn-sm ${
                                  downloadSelectedFiles[String(download.id)] ? 'btn-pulse' : ''
                                }`}
                                type="button"
                                onClick={() => handleUploadDownloadFile(download.id)}
                                disabled={
                                  String(download.id).startsWith('tmp-') ||
                                  downloadUploadingId === Number(download.id)
                                }
                              >
                                {downloadUploadingId === Number(download.id) ? '...' : 'Upload'}
                              </button>
                              <button
                                className="btn btn-danger btn-icon"
                                type="button"
                                onClick={() => handleDeleteDownloadDraft(String(download.id))}
                              >
                                ×
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    style={{ marginTop: '12px' }}
                    onClick={handleAddDownloadDraft}
                  >
                    + Add Download
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {toast && (
        <div className="toast-container">
          <div className={`toast toast-${toast.type}`}>
            {toast.type === 'success' ? '✓' : '⚠'} {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
};

export default Admin;
