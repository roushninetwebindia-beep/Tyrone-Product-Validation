import React, { useEffect, useMemo, useState } from 'react';
import { api, getApiUrl } from './api';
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

const Admin: React.FC = () => {
  const [products, setProducts] = useState<any[]>([]);
  const [activeProductId, setActiveProductId] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState('info');
  const [activeCategory, setActiveCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [savingProduct, setSavingProduct] = useState(false);
  const [toast, setToast] = useState<{ msg: string; type: 'success' | 'error' } | null>(null);
  const [selectedImageFiles, setSelectedImageFiles] = useState<Record<string, File | null>>({});
  const [imageUploading, setImageUploading] = useState(false);
  const [numImageFields, setNumImageFields] = useState(1);
  const [imageDeletingId, setImageDeletingId] = useState<string | null>(null);
  const [downloadUploadingId, setDownloadUploadingId] = useState<number | null>(null);
  const [downloadSelectedFiles, setDownloadSelectedFiles] = useState<Record<number, File | null>>({});
  const [fullProduct, setFullProduct] = useState<any>(null);
  const [productDraft, setProductDraft] = useState<any>(null);
  const [savedProductSnapshot, setSavedProductSnapshot] = useState('');

  const resolveImageUrl = (imageUrl?: string | null) => {
    if (!imageUrl) return '';
    return imageUrl.startsWith('http') ? imageUrl : `${getApiUrl()}${imageUrl}`;
  };

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 3000);
  };

  const loadProducts = async () => {
    try {
      const data = await api.products.list();
      setProducts(data);
      setActiveProductId((current) => {
        if (current && data.some((product) => product.id === current)) return current;
        return null;
      });
      setLoading(false);
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const loadFullProduct = async (id: number) => {
    try {
      const data = await api.specifications.full(id);
      setFullProduct(data);
      setProductDraft(data.product);
      setSavedProductSnapshot(JSON.stringify(data.product));
      const uploadedCount = IMAGE_SLOTS.filter((slot) => data.product[slot.field]).length;
      setNumImageFields(Math.max(1, uploadedCount));
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  useEffect(() => {
    if (activeProductId) {
      loadFullProduct(activeProductId);
      setSelectedImageFiles({});
      setNumImageFields(1);
    } else {
      setFullProduct(null);
      setProductDraft(null);
      setSavedProductSnapshot('');
    }
  }, [activeProductId]);

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory = activeCategory === 'All' || product.category === activeCategory;
      const matchesSearch =
        !query ||
        product.title.toLowerCase().includes(query) ||
        product.model.toLowerCase().includes(query);
      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, products, searchQuery]);

  const categoryCounts = useMemo(
    () =>
      PRODUCT_CATEGORIES.reduce<Record<string, number>>((acc, category) => {
        acc[category] =
          category === 'All' ? products.length : products.filter((product) => product.category === category).length;
        return acc;
      }, {}),
    [products]
  );

  const hasUnsavedProductChanges = useMemo(() => {
    if (!productDraft || !savedProductSnapshot) return false;
    return JSON.stringify(productDraft) !== savedProductSnapshot;
  }, [productDraft, savedProductSnapshot]);

  const handleAddProduct = async () => {
    const title = prompt('Enter product title:');
    if (!title) return;
    try {
      const res = await api.products.create({
        title,
        model: 'New Model',
        category: activeCategory !== 'All' ? activeCategory : 'Server Boards',
        description: 'New Description',
        image_url: null,
      });
      showToast('Product added successfully');
      await loadProducts();
      setActiveProductId(res.id);
      setActiveTab('info');
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleDeleteProduct = async (id: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm('Are you sure you want to delete this product?')) return;
    try {
      await api.products.delete(id);
      showToast('Product deleted');
      if (activeProductId === id) setActiveProductId(null);
      await loadProducts();
    } catch (e: any) {
      showToast(e.message, 'error');
    }
  };

  const handleUpdateProductDraft = (field: string, value: any) => {
    setProductDraft((current: any) => ({
      ...(current || {}),
      [field]: value,
    }));
  };

  const handleSaveProduct = async () => {
    if (!activeProductId || !productDraft || !hasUnsavedProductChanges) return true;
    try {
      setSavingProduct(true);
      await api.products.update(activeProductId, productDraft);
      setFullProduct((current: any) => ({
        ...current,
        product: productDraft,
      }));
      setSavedProductSnapshot(JSON.stringify(productDraft));
      await loadProducts();
      showToast('Product changes saved');
      return true;
    } catch (e: any) {
      showToast(e.message, 'error');
      return false;
    } finally {
      setSavingProduct(false);
    }
  };

  const handleBackToProducts = async () => {
    if (hasUnsavedProductChanges) {
      const shouldSave = window.confirm('You have unsaved changes. Click OK to save them, or Cancel to discard them.');
      if (shouldSave) {
        const saved = await handleSaveProduct();
        if (!saved) return;
      } else if (savedProductSnapshot) {
        setProductDraft(JSON.parse(savedProductSnapshot));
      }
    }
    setActiveProductId(null);
  };

  const handleOpenProduct = async (productId: number) => {
    if (activeProductId === productId) return;
    if (hasUnsavedProductChanges) {
      const shouldSave = window.confirm('You have unsaved changes. Click OK to save them, or Cancel to discard them.');
      if (shouldSave) {
        const saved = await handleSaveProduct();
        if (!saved) return;
      } else if (savedProductSnapshot) {
        setProductDraft(JSON.parse(savedProductSnapshot));
      }
    }
    setActiveProductId(productId);
    setActiveTab('info');
  };

  const handleUploadImage = async (slotKey: string) => {
    if (!activeProductId) return;
    try {
      setImageUploading(true);
      const slot = IMAGE_SLOTS.find((item) => item.key === slotKey);
      const file = selectedImageFiles[slotKey];
      if (!slot || !file) return;
      const result = await api.products.uploadImage(activeProductId, slot.key, file);
      setFullProduct((current: any) => ({
        ...current,
        product: {
          ...current.product,
          [slot.field]: result.image_url,
        },
      }));
      await loadProducts();
      await loadFullProduct(activeProductId);
      setSelectedImageFiles((prev) => ({ ...prev, [slotKey]: null }));
      showToast('Image uploaded successfully');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setImageUploading(false);
    }
  };

  const handleDeleteImage = async (slotKey: string) => {
    if (!activeProductId || !window.confirm('Are you sure you want to delete this image?')) return;
    try {
      setImageDeletingId(slotKey);
      const slot = IMAGE_SLOTS.find((item) => item.key === slotKey);
      if (!slot) return;
      await api.products.update(activeProductId, { [slot.field]: null });
      setProductDraft((current: any) => {
        const next = {
          ...(current || {}),
          [slot.field]: null,
        };
        setSavedProductSnapshot(JSON.stringify(next));
        return next;
      });
      setFullProduct((current: any) => ({
        ...current,
        product: {
          ...current.product,
          [slot.field]: null,
        },
      }));
      await loadProducts();
      showToast('Image deleted successfully');
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setImageDeletingId(null);
    }
  };

  const handleUploadDownloadFile = async (downloadId: number) => {
    const fileInput = document.getElementById(`dl-file-input-${downloadId}`) as HTMLInputElement;
    const file = fileInput?.files?.[0];

    if (!file) {
      showToast('Please select a file', 'error');
      return;
    }

    try {
      setDownloadUploadingId(downloadId);
      await api.downloads.uploadFile(downloadId, file);
      showToast('File uploaded successfully');
      fileInput.value = '';
      setDownloadSelectedFiles((prev) => ({ ...prev, [downloadId]: null }));
      loadFullProduct(activeProductId!);
    } catch (e: any) {
      showToast(e.message, 'error');
    } finally {
      setDownloadUploadingId(null);
    }
  };

  const handleDownloadFileSelect = (downloadId: number, event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setDownloadSelectedFiles((prev) => ({ ...prev, [downloadId]: file || null }));
  };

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
        <div className="admin-header-brand">
          <div className="admin-logo-mark">TV</div>
          <h1>
            Tyrone Admin <span>V1.0</span>
          </h1>
        </div>
        <div className="admin-header-right">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <div className="admin-status-dot"></div>
            <span className="admin-status-text">Backend Connected</span>
          </div>
          <a href="/" target="_blank" rel="noreferrer" className="admin-view-btn">
            View Site →
          </a>
        </div>
      </header>

      <div className="admin-body">
        <aside className="admin-sidebar">
          <div className="sidebar-top">
            <div className="sidebar-title-text">Board Types</div>
            <div className="sidebar-count">{products.length} PRODUCTS</div>
          </div>
          <div className="sidebar-list sidebar-list-categories">
            {PRODUCT_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                className={`sidebar-category-btn ${activeCategory === category ? 'active' : ''}`}
                onClick={() => setActiveCategory(category)}
              >
                <span>{category}</span>
                <span className="sidebar-category-count">{categoryCounts[category] ?? 0}</span>
              </button>
            ))}
          </div>
        </aside>

        <main className="admin-main">
          {!activeProductId ? (
            <section className="catalog-panel catalog-panel-full">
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
                  <button className="sidebar-add-btn catalog-add-btn" onClick={handleAddProduct}>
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
                    {product.badge && <div className={`sidebar-item-badge ${getBadgeClass(product.badge)}`}>{product.badge}</div>}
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

      {activeProductId && fullProduct ? (
        <div className="editor-page-shell">
          <div className="editor-page">
            <>
              <div className="editor-header">
                <div className="editor-header-left">
                  <button type="button" className="editor-back-btn" onClick={handleBackToProducts}>
                    {'← Back to Products'}
                  </button>
                  <h2>{productDraft?.title || fullProduct.product.title}</h2>
                  <div className="editor-subtitle">
                    ID: {fullProduct.product.id} | SKU: {productDraft?.sku || fullProduct.product.sku || 'N/A'}
                  </div>
                </div>
                <button
                  type="button"
                  className="editor-save-all"
                  onClick={handleSaveProduct}
                  disabled={!hasUnsavedProductChanges || savingProduct}
                >
                  {savingProduct ? 'Saving...' : hasUnsavedProductChanges ? 'Save Changes' : 'Saved'}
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
                        <input className="form-input" value={productDraft?.title || ''} onChange={(e) => handleUpdateProductDraft('title', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Model</label>
                        <input className="form-input" value={productDraft?.model || ''} onChange={(e) => handleUpdateProductDraft('model', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Category</label>
                        <select className="form-select" value={productDraft?.category || ''} onChange={(e) => handleUpdateProductDraft('category', e.target.value)}>
                          <option value="Server Boards">Server Boards</option>
                          <option value="Workstation Boards">Workstation Boards</option>
                          <option value="GPU Systems">GPU Systems</option>
                          <option value="Storage Servers">Storage Servers</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label className="form-label">Badge</label>
                        <select className="form-select" value={productDraft?.badge || ''} onChange={(e) => handleUpdateProductDraft('badge', e.target.value || null)}>
                          <option value="">None</option>
                          <option value="NEW">NEW</option>
                          <option value="AI READY">AI READY</option>
                          <option value="BESTSELLER">BESTSELLER</option>
                        </select>
                      </div>
                      <div className="form-group">
                        <label className="form-label">Eyebrow (Red Label)</label>
                        <input
                          className="form-input"
                          placeholder="e.g., ENTERPRISE SERVER MOTHERBOARD"
                          value={productDraft?.eyebrow || ''}
                          onChange={(e) => handleUpdateProductDraft('eyebrow', e.target.value || null)}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Subtitle</label>
                        <input
                          className="form-input"
                          placeholder={'e.g., Dual 4th Gen Xeon Scalable - E-ATX, 12" x 13"'}
                          value={productDraft?.subtitle || ''}
                          onChange={(e) => handleUpdateProductDraft('subtitle', e.target.value || null)}
                        />
                      </div>
                      <div className="form-group">
                        <label className="form-label">Featured</label>
                        <select className="form-select" value={productDraft?.featured ? 'yes' : 'no'} onChange={(e) => handleUpdateProductDraft('featured', e.target.value === 'yes')}>
                          <option value="no">No</option>
                          <option value="yes">Yes</option>
                        </select>
                      </div>
                      <div className="form-group span-2">
                        <label className="form-label">Description</label>
                        <textarea className="form-textarea" value={productDraft?.description || ''} onChange={(e) => handleUpdateProductDraft('description', e.target.value)} />
                      </div>
                      <div className="form-group span-2">
                        <label className="form-label">Product Images</label>
                        <div className="image-slot-grid">
                          {IMAGE_SLOTS.slice(0, numImageFields).map((slot) => {
                            const currentUrl = productDraft?.[slot.field] || fullProduct.product[slot.field];
                            const selectedFile = selectedImageFiles[slot.key];
                            return (
                              <div key={slot.key} className="image-slot-card">
                                <div className="image-slot-head">
                                  <span>{slot.label}</span>
                                  <div className="image-slot-actions">
                                    <div className="image-eye-wrapper">
                                      <button
                                        className="image-eye-icon"
                                        type="button"
                                        title={currentUrl ? 'Preview image' : 'No image uploaded'}
                                      >
                                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                          <circle cx="12" cy="12" r="3"></circle>
                                        </svg>
                                      </button>
                                      <div className="image-preview-tooltip">
                                        {currentUrl ? (
                                          <img src={resolveImageUrl(currentUrl)} alt={`${fullProduct.product.title} ${slot.label}`} />
                                        ) : (
                                          <svg width="150" height="150" viewBox="0 0 150 150" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ background: '#f0f0f0' }}>
                                            <rect width="150" height="150" fill="#f5f5f5" />
                                            <circle cx="75" cy="55" r="20" fill="#ddd" stroke="#999" strokeWidth="1" />
                                            <path d="M20 130 L50 90 L80 110 L130 40" stroke="#999" strokeWidth="2" fill="none" />
                                            <text x="75" y="140" fontSize="12" textAnchor="middle" fill="#999">
                                              No image
                                            </text>
                                          </svg>
                                        )}
                                      </div>
                                    </div>
                                    {currentUrl && (
                                      <button
                                        className="btn btn-danger btn-icon btn-xs"
                                        type="button"
                                        onClick={() => handleDeleteImage(slot.key)}
                                        disabled={imageDeletingId === slot.key}
                                        title="Delete image"
                                        style={{ fontSize: '12px', padding: '4px 6px', height: 'auto' }}
                                      >
                                        {imageDeletingId === slot.key ? '...' : '×'}
                                      </button>
                                    )}
                                    <span className="image-slot-status">{currentUrl ? 'Uploaded' : 'SVG fallback'}</span>
                                  </div>
                                </div>
                                <input
                                  className="form-input"
                                  type="file"
                                  accept="image/*"
                                  onChange={(e) => setSelectedImageFiles((prev) => ({ ...prev, [slot.key]: e.target.files?.[0] || null }))}
                                />
                                <div className="form-help-row">
                                  <span className="form-help-text">{selectedFile ? `Selected: ${selectedFile.name}` : 'Choose a local file'}</span>
                                  <button className="btn btn-secondary btn-sm" type="button" onClick={() => handleUploadImage(slot.key)} disabled={imageUploading}>
                                    {imageUploading ? 'Uploading...' : 'Upload'}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                        {numImageFields < IMAGE_SLOTS.length && (
                          <button className="btn btn-primary btn-sm" onClick={() => setNumImageFields((prev) => prev + 1)} type="button" style={{ marginTop: '12px' }}>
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
                        <input className="form-input" value={productDraft?.sku || ''} onChange={(e) => handleUpdateProductDraft('sku', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label className="form-label">MPN</label>
                        <input className="form-input" value={productDraft?.mpn || ''} onChange={(e) => handleUpdateProductDraft('mpn', e.target.value)} />
                      </div>
                      <div className="form-group">
                        <label className="form-label">EAN</label>
                        <input className="form-input" value={productDraft?.ean || ''} onChange={(e) => handleUpdateProductDraft('ean', e.target.value)} />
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
                        {fullProduct.product.specs &&
                          fullProduct.product.specs
                            .sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0))
                            .map((spec: any, idx: number) => (
                              <tr key={spec.id}>
                                <td>
                                  <input className="form-input" defaultValue={spec.label} id={`spec-label-${spec.id}`} />
                                </td>
                                <td style={{ display: 'flex', gap: '6px' }}>
                                  <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={async () => {
                                      const label = (document.getElementById(`spec-label-${spec.id}`) as HTMLInputElement).value;
                                      if (label) {
                                        await api.specs.update(spec.id, { label, sort_order: idx });
                                        showToast('Spec updated');
                                        loadFullProduct(activeProductId!);
                                      }
                                    }}
                                  >
                                    Save
                                  </button>
                                  <button
                                    className="btn btn-danger btn-icon"
                                    onClick={() => {
                                      if (window.confirm('Delete this spec?')) {
                                        api.specs.delete(spec.id).then(() => {
                                          showToast('Spec deleted');
                                          loadFullProduct(activeProductId!);
                                        });
                                      }
                                    }}
                                  >
                                    ×
                                  </button>
                                </td>
                              </tr>
                            ))}
                        <tr>
                          <td>
                            <input id="new-spec-label" className="form-input" placeholder="e.g., Dual LGA4677" />
                          </td>
                          <td>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={async () => {
                                const label = (document.getElementById('new-spec-label') as HTMLInputElement).value;
                                const nextOrder = fullProduct.product.specs ? fullProduct.product.specs.length : 0;
                                if (label) {
                                  await api.specs.add(activeProductId!, { label, sort_order: nextOrder });
                                  (document.getElementById('new-spec-label') as HTMLInputElement).value = '';
                                  showToast('Spec added');
                                  loadFullProduct(activeProductId!);
                                }
                              }}
                            >
                              Add
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                {activeTab === 'specs' && (
                  <div className="form-section">
                    <div className="form-section-title">Specification Sections</div>
                    <p style={{ fontSize: '13px', color: 'var(--text-mid)', marginBottom: '16px' }}>
                      Manage sections and rows for the Specifications page.
                    </p>
                    {fullProduct.spec_sections.map((sec: any) => (
                      <div key={sec.id} className="spec-section-block">
                        <div className="spec-section-head">
                          <div className="spec-section-head-label">
                            {sec.section_name} ({sec.tab_name})
                          </div>
                          <button className="btn btn-danger btn-sm" onClick={() => api.sections.delete(sec.id).then(() => loadFullProduct(activeProductId!))}>
                            Delete Section
                          </button>
                        </div>
                        <div className="spec-section-body">
                          <table className="inline-table">
                            <thead>
                              <tr>
                                <th>Label</th>
                                <th>Value</th>
                                <th></th>
                              </tr>
                            </thead>
                            <tbody>
                              {sec.rows.map((row: any) => (
                                <tr key={row.id}>
                                  <td>
                                    <input className="form-input" defaultValue={row.label} onBlur={(e) => api.rows.update(row.id, { label: e.target.value })} />
                                  </td>
                                  <td>
                                    <input className="form-input" defaultValue={row.value} onBlur={(e) => api.rows.update(row.id, { value: e.target.value })} />
                                  </td>
                                  <td>
                                    <button className="btn btn-danger btn-icon" onClick={() => api.rows.delete(row.id).then(() => loadFullProduct(activeProductId!))}>
                                      ×
                                    </button>
                                  </td>
                                </tr>
                              ))}
                              <tr>
                                <td>
                                  <input id={`new-lbl-${sec.id}`} className="form-input" placeholder="New Label" />
                                </td>
                                <td>
                                  <input id={`new-val-${sec.id}`} className="form-input" placeholder="New Value" />
                                </td>
                                <td>
                                  <button
                                    className="btn btn-secondary btn-sm"
                                    onClick={async () => {
                                      const lbl = (document.getElementById(`new-lbl-${sec.id}`) as HTMLInputElement).value;
                                      const val = (document.getElementById(`new-val-${sec.id}`) as HTMLInputElement).value;
                                      if (lbl && val) {
                                        await api.rows.add(sec.id, { label: lbl, value: val });
                                        loadFullProduct(activeProductId!);
                                      }
                                    }}
                                  >
                                    Add
                                  </button>
                                </td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ))}
                    <button
                      className="btn btn-primary"
                      onClick={async () => {
                        const name = prompt('Section Name:');
                        const tab = prompt('Tab Name (overview/specs):', 'specs');
                        if (name && tab) {
                          await api.sections.add(activeProductId!, { section_name: name, tab_name: tab });
                          loadFullProduct(activeProductId!);
                        }
                      }}
                    >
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
                          <th style={{ width: '40px' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {fullProduct.parts.map((p: any) => (
                          <tr key={p.id}>
                            <td>
                              <input className="form-input" defaultValue={p.part_number} onBlur={(e) => api.parts.update(p.id, { part_number: e.target.value })} />
                            </td>
                            <td>
                              <input className="form-input" defaultValue={p.description} onBlur={(e) => api.parts.update(p.id, { description: e.target.value })} />
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              <input type="checkbox" defaultChecked={p.included} onChange={(e) => api.parts.update(p.id, { included: e.target.checked })} />
                            </td>
                            <td>
                              <button className="btn btn-danger btn-icon" onClick={() => api.parts.delete(p.id).then(() => loadFullProduct(activeProductId!))}>
                                ×
                              </button>
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td>
                            <input id="new-part-no" className="form-input" placeholder="Part Number" />
                          </td>
                          <td>
                            <input id="new-part-desc" className="form-input" placeholder="Description" />
                          </td>
                          <td style={{ textAlign: 'center' }}>
                            <input id="new-part-inc" type="checkbox" defaultChecked={true} />
                          </td>
                          <td>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={async () => {
                                const pn = (document.getElementById('new-part-no') as HTMLInputElement).value;
                                const desc = (document.getElementById('new-part-desc') as HTMLInputElement).value;
                                const inc = (document.getElementById('new-part-inc') as HTMLInputElement).checked;
                                if (pn && desc) {
                                  await api.parts.add(activeProductId!, { part_number: pn, description: desc, included: inc });
                                  loadFullProduct(activeProductId!);
                                }
                              }}
                            >
                              Add
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                {activeTab === 'downloads' && (
                  <div className="form-section">
                    <div className="form-section-title">Downloads & Resources</div>
                    <p style={{ fontSize: '13px', color: 'var(--text-mid)', marginBottom: '16px' }}>
                      Manage product downloads like manuals, BIOS, and drivers.
                    </p>
                    <table className="inline-table">
                      <thead>
                        <tr>
                          <th style={{ width: '120px' }}>Section</th>
                          <th style={{ width: '150px' }}>Title</th>
                          <th>Description</th>
                          <th style={{ width: '100px' }}>Version</th>
                          <th style={{ width: '100px' }}>Date</th>
                          <th style={{ width: '80px' }}>Size</th>
                          <th style={{ width: '150px' }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {fullProduct.downloads.map((dl: any) => (
                          <tr key={dl.id}>
                            <td>
                              <input className="form-input" defaultValue={dl.section} onBlur={(e) => api.downloads.update(dl.id, { section: e.target.value })} />
                            </td>
                            <td>
                              <input className="form-input" defaultValue={dl.title} onBlur={(e) => api.downloads.update(dl.id, { title: e.target.value })} />
                            </td>
                            <td>
                              <input className="form-input" defaultValue={dl.description} onBlur={(e) => api.downloads.update(dl.id, { description: e.target.value })} />
                            </td>
                            <td>
                              <input className="form-input" defaultValue={dl.version || ''} onBlur={(e) => api.downloads.update(dl.id, { version: e.target.value })} />
                            </td>
                            <td style={{ fontSize: '12px', color: 'var(--text-mid)' }}>{dl.release_date || '-'}</td>
                            <td style={{ fontSize: '12px', color: 'var(--text-mid)' }}>{dl.size || '-'}</td>
                            <td style={{ display: 'flex', gap: '4px', alignItems: 'center', justifyContent: 'flex-end' }}>
                              <div style={{ display: 'flex', gap: '4px' }}>
                                <input type="file" id={`dl-file-input-${dl.id}`} style={{ display: 'none' }} onChange={(e) => handleDownloadFileSelect(dl.id, e)} />
                                <button
                                  className="btn btn-secondary btn-sm"
                                  onClick={() => document.getElementById(`dl-file-input-${dl.id}`)?.click()}
                                  disabled={downloadUploadingId === dl.id}
                                  title="Upload file"
                                >
                                  {downloadUploadingId === dl.id ? '...' : '↑'}
                                </button>
                                <button
                                  className={`btn btn-primary btn-sm ${downloadSelectedFiles[dl.id] ? 'btn-pulse' : ''}`}
                                  onClick={() => handleUploadDownloadFile(dl.id)}
                                  disabled={downloadUploadingId === dl.id}
                                  title="Confirm upload"
                                >
                                  {downloadUploadingId === dl.id ? '...' : '✓'}
                                </button>
                                <button className="btn btn-danger btn-icon" onClick={() => api.downloads.delete(dl.id).then(() => loadFullProduct(activeProductId!))}>
                                  ×
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        <tr>
                          <td>
                            <input id="new-dl-sec" className="form-input" placeholder="e.g. BIOS" />
                          </td>
                          <td>
                            <input id="new-dl-title" className="form-input" placeholder="Title" />
                          </td>
                          <td>
                            <input id="new-dl-desc" className="form-input" placeholder="Description" />
                          </td>
                          <td>
                            <input id="new-dl-ver" className="form-input" placeholder="Version" />
                          </td>
                          <td style={{ fontSize: '12px', color: 'var(--text-mid)' }}>-</td>
                          <td style={{ fontSize: '12px', color: 'var(--text-mid)' }}>-</td>
                          <td style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={async () => {
                                const sec = (document.getElementById('new-dl-sec') as HTMLInputElement).value;
                                const title = (document.getElementById('new-dl-title') as HTMLInputElement).value;
                                const desc = (document.getElementById('new-dl-desc') as HTMLInputElement).value;
                                const ver = (document.getElementById('new-dl-ver') as HTMLInputElement).value;
                                if (sec && title) {
                                  await api.downloads.add(activeProductId!, {
                                    section: sec,
                                    title,
                                    description: desc,
                                    version: ver,
                                  });
                                  loadFullProduct(activeProductId!);
                                }
                              }}
                            >
                              Add
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          </div>
        </div>
      ) : null}


      {toast && (
        <div className="toast-container">
          <div className={`toast toast-${toast.type}`}>{toast.type === 'success' ? '✓' : '⚠'} {toast.msg}</div>
        </div>
      )}
    </div>
  );
};

export default Admin;
