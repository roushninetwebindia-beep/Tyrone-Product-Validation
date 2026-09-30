import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Navigation from '../../components/Navigation/Navigation';
import Footer from '../../components/Footer/Footer';
import { getApiUrl } from '../../config';
//@ts-ignore
import './Specifications.css';

const sectionHasContent = (section: any) =>
  Array.isArray(section?.rows) &&
  section.rows.some((row: any) => String(row?.label || '').trim() || String(row?.value || '').trim());

const isOverviewAvailable = (payload: any) =>
  payload?.product?.show_overview !== false &&
  Array.isArray(payload?.spec_sections) &&
  payload.spec_sections.some(
    (section: any) => String(section?.tab_name || '').trim().toLowerCase() === 'overview' && sectionHasContent(section)
  );

const Specifications: React.FC = () => {
  const navigate = useNavigate();
  const { productId } = useParams();
  const [activeTab, setActiveTab] = useState('overview');
  const [activeImageSlot, setActiveImageSlot] = useState<'front' | 'side' | 'top' | 'internal' | 'io'>('front');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${getApiUrl()}/specifications/${productId || 1}`)
      .then(res => res.json())
      .then(d => {
        setData(d);
        setActiveTab(isOverviewAvailable(d) ? 'overview' : 'specs');
        setLoading(false);
        // Get uploaded image slots and set active to first one if available
        const imageSlots = [
          { key: 'front', label: 'FRONT', field: 'image_url' },
          { key: 'side', label: 'SIDE', field: 'side_image_url' },
          { key: 'top', label: 'TOP', field: 'top_image_url' },
          { key: 'internal', label: 'INT', field: 'internal_image_url' },
          { key: 'io', label: 'I/O', field: 'io_image_url' },
        ] as const;
        const uploadedSlots = imageSlots.filter(slot => d.product[slot.field]);
        if (uploadedSlots.length > 0) {
          setActiveImageSlot(uploadedSlots[0].key);
        } else {
          setActiveImageSlot('front');
        }
      })
      .catch(err => {
        console.error("Failed to fetch specs", err);
        setLoading(false);
      });
  }, [productId]);

  // If an admin hides or empties Overview while it is selected, move to a visible tab.
  useEffect(() => {
    if (data && activeTab === 'overview' && !isOverviewAvailable(data)) {
      setActiveTab('specs');
    }
  }, [activeTab, data]);

  // Auto-refresh every 3 seconds to pick up changes from backend
  useEffect(() => {
    const interval = setInterval(() => {
      fetch(`${getApiUrl()}/specifications/${productId || 1}`)
        .then(res => res.json())
        .then(d => setData(d))
        .catch(err => console.error("Failed to refresh specs", err));
    }, 3000);
    return () => clearInterval(interval);
  }, [productId]);

  // Reset active image slot if all images are deleted
  useEffect(() => {
    if (data) {
      const imageSlots = [
        { key: 'front', label: 'FRONT', field: 'image_url' },
        { key: 'side', label: 'SIDE', field: 'side_image_url' },
        { key: 'top', label: 'TOP', field: 'top_image_url' },
        { key: 'internal', label: 'INT', field: 'internal_image_url' },
        { key: 'io', label: 'I/O', field: 'io_image_url' },
      ] as const;
      const uploadedSlots = imageSlots.filter(slot => data.product[slot.field]);
      if (uploadedSlots.length === 0) {
        setActiveImageSlot('front');
      }
    }
  }, [data]);

  const switchTab = (tab: string) => {
    setActiveTab(tab);
  };

  const toast = (msg: string) => {
    alert(msg);
  };

  const handleDownload = (download: any, productModel: string) => {
    if (download.download_url) {
      const url = download.download_url.startsWith('http') 
        ? download.download_url 
        : `${getApiUrl()}${download.download_url}`;
      
      // Fetch the file as a blob to force download
      fetch(url)
        .then(response => {
          if (!response.ok) throw new Error('Download failed');
          return response.blob();
        })
        .then(blob => {
          // Get file extension from URL or default to empty
          const urlParts = url.split('.');
          const fileExtension = urlParts.length > 1 ? '.' + urlParts[urlParts.length - 1].split('?')[0] : '';
          
          // Construct filename: model-section-version
          const section = download.section?.toLowerCase() || 'file';
          const version = download.version ? `-${download.version}` : '';
          const filename = `${productModel}-${section}${version}${fileExtension}`;
          
          // Create blob URL and download
          const blobUrl = window.URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = blobUrl;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          
          // Clean up blob URL
          setTimeout(() => window.URL.revokeObjectURL(blobUrl), 100);
        })
        .catch(err => {
          console.error('Download error:', err);
          toast('⚠ Error downloading file');
        });
    } else {
      toast('⚠ Download link not available');
    }
  };

  const submitDriver = () => {
    const m = (document.getElementById('os-mfr') as HTMLSelectElement)?.value;
    const o = (document.getElementById('os-ver') as HTMLSelectElement)?.value;
    const c = (document.getElementById('comp-type') as HTMLSelectElement)?.value;
    if (!m || !o || !c) {
      toast('⚠ Please select all three fields first.');
    } else {
      toast('⬇ Fetching ' + c + ' driver for ' + o + '...');
    }
  };

  void submitDriver;

  if (loading) {
    return <div style={{ padding: '100px', textAlign: 'center', color: '#fff' }}>Loading specifications...</div>;
  }

  if (!data) {
    return <div style={{ padding: '100px', textAlign: 'center', color: '#fff' }}>Failed to load product data.</div>;
  }

  const { product, spec_sections, parts, downloads } = data;
  const heroWatermark = (product.model || product.title || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
  const imageSlots = [
    { key: 'front', label: 'FRONT', field: 'image_url' },
    { key: 'side', label: 'SIDE', field: 'side_image_url' },
    { key: 'top', label: 'TOP', field: 'top_image_url' },
    { key: 'internal', label: 'INT', field: 'internal_image_url' },
    { key: 'io', label: 'I/O', field: 'io_image_url' },
  ] as const;

  const resolveImageUrl = (imageUrl?: string | null) => {
    if (!imageUrl) return '';
    return imageUrl.startsWith('http') ? imageUrl : `${getApiUrl()}${imageUrl}`;
  };

  // Get only uploaded images (filter out empty slots)
  const uploadedImageSlots = imageSlots.filter(slot => product[slot.field]);

  const activeImageUrl = resolveImageUrl(product[imageSlots.find((slot) => slot.key === activeImageSlot)?.field || 'image_url']);

  // Filter sections by tab
  const overviewSections = spec_sections.filter(
    (s: any) => String(s.tab_name || '').trim().toLowerCase() === 'overview' && sectionHasContent(s)
  );
  const specsSections = spec_sections.filter(
    (s: any) => String(s.tab_name || '').trim().toLowerCase() === 'specs'
  );
  const showOverview = product.show_overview !== false && overviewSections.length > 0;

  return (
    <>
      <Navigation />

      {/* HERO SECTION */}
      <section
        className="hero-specs"
        style={{ ['--hero-watermark' as any]: `'${heroWatermark}'` }}
      >
        <div className="breadcrumb">
          <a href="/" onClick={(e) => { e.preventDefault(); navigate('/'); }}>
            Home
          </a>
          <span className="sep">›</span>
          <a href="/products" onClick={(e) => { e.preventDefault(); navigate('/products'); }}>
            Products
          </a>
          <span className="sep">›</span>
          <span className="current">{product.title}</span>
        </div>

        <div className="hero-inner">
          {/* LEFT: IMAGE */}
          <div>
            <div className="img-main">
              {uploadedImageSlots.length > 0 && (
                <button
                  className="img-nav-arrow img-nav-left"
                  type="button"
                  onClick={() => {
                    const currentIndex = uploadedImageSlots.findIndex(s => s.key === activeImageSlot);
                    const prevIndex = currentIndex === 0 ? uploadedImageSlots.length - 1 : currentIndex - 1;
                    setActiveImageSlot(uploadedImageSlots[prevIndex].key);
                  }}
                  title="Previous image"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="15 18 9 12 15 6"></polyline>
                  </svg>
                </button>
              )}

              {uploadedImageSlots.length > 0 ? (
                <img src={activeImageUrl} alt={`${product.title} ${activeImageSlot}`} />
              ) : (
                <svg viewBox="0 0 160 220" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <rect x="20" y="10" width="120" height="200" rx="3" fill="#E8E9EF" stroke="#C5C8DA" strokeWidth="1.2" />
                  <rect x="24" y="14" width="112" height="192" rx="2" fill="#F4F5F8" />
                  {/* Drive bays top */}
                  <rect x="28" y="20" width="104" height="8" rx="1" fill="#E0E2EA" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="28" y="30" width="104" height="8" rx="1" fill="#E0E2EA" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="28" y="40" width="104" height="8" rx="1" fill="#E0E2EA" stroke="#C8CAD8" strokeWidth="0.5" />
                  {/* Optical bay */}
                  <rect x="28" y="52" width="104" height="14" rx="1" fill="#DADBEA" stroke="#C0C2D4" strokeWidth="0.5" />
                  <rect x="60" y="57" width="60" height="4" rx="0.5" fill="#C8CAD8" />
                  {/* Power btn */}
                  <circle cx="40" cy="59" r="4" fill="#E8E9EF" stroke="#B0B3C8" strokeWidth="0.8" />
                  <circle cx="40" cy="59" r="2" fill="#ED3833" opacity="0.85" />
                  {/* HDD section */}
                  <rect x="28" y="72" width="104" height="100" rx="1" fill="#ECEDF3" stroke="#D0D2DF" strokeWidth="0.5" />
                  <rect x="32" y="76" width="46" height="20" rx="1" fill="#E2E3EC" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="32" y="98" width="46" height="20" rx="1" fill="#E2E3EC" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="82" y="76" width="46" height="20" rx="1" fill="#E2E3EC" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="82" y="98" width="46" height="20" rx="1" fill="#E2E3EC" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="32" y="120" width="46" height="20" rx="1" fill="#E2E3EC" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="82" y="120" width="46" height="20" rx="1" fill="#E2E3EC" stroke="#C8CAD8" strokeWidth="0.5" />
                  {/* LEDs */}
                  <rect x="34" y="78" width="3" height="2" rx="0.5" fill="#1face2" opacity="0.9" />
                  <rect x="39" y="78" width="3" height="2" rx="0.5" fill="#ED3833" opacity="0.7" />
                  <rect x="84" y="78" width="3" height="2" rx="0.5" fill="#1face2" opacity="0.6" />
                  {/* Bottom */}
                  <rect x="28" y="178" width="104" height="24" rx="1" fill="#E0E2EA" stroke="#C8CAD8" strokeWidth="0.5" />
                  <rect x="32" y="182" width="60" height="16" rx="0.5" fill="#D8DAE6" />
                  <line x1="32" y1="185" x2="92" y2="185" stroke="#C5C8DA" strokeWidth="0.8" />
                  <line x1="32" y1="188" x2="92" y2="188" stroke="#C5C8DA" strokeWidth="0.8" />
                  <line x1="32" y1="191" x2="92" y2="191" stroke="#C5C8DA" strokeWidth="0.8" />
                  <line x1="32" y1="194" x2="92" y2="194" stroke="#C5C8DA" strokeWidth="0.8" />
                  <rect x="96" y="182" width="32" height="16" rx="0.5" fill="#DADBEA" stroke="#C5C8DA" strokeWidth="0.5" />
                  <circle cx="112" cy="190" r="5" fill="#E8E9EF" stroke="#C5C8DA" strokeWidth="0.5" />
                  {/* Top brand bar */}
                  <rect x="20" y="10" width="120" height="3" rx="1.5" fill="url(#tg)" />
                  <defs>
                    <linearGradient id="tg" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#0F133A" stopOpacity="0" />
                      <stop offset="30%" stopColor="#ED3833" stopOpacity="0.7" />
                      <stop offset="60%" stopColor="#1face2" stopOpacity="0.7" />
                      <stop offset="100%" stopColor="#0F133A" stopOpacity="0" />
                    </linearGradient>
                  </defs>
                </svg>
              )}

              {uploadedImageSlots.length > 0 && (
                <button
                  className="img-nav-arrow img-nav-right"
                  type="button"
                  onClick={() => {
                    const currentIndex = uploadedImageSlots.findIndex(s => s.key === activeImageSlot);
                    const nextIndex = currentIndex === uploadedImageSlots.length - 1 ? 0 : currentIndex + 1;
                    setActiveImageSlot(uploadedImageSlots[nextIndex].key);
                  }}
                  title="Next image"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="9 18 15 12 9 6"></polyline>
                  </svg>
                </button>
              )}
            </div>
            <div className="img-nav-container">
              <div className="img-thumbs">
                {uploadedImageSlots.map((slot) => {
                  const slotImageUrl = product[slot.field];
                  return (
                    <button
                      key={slot.key}
                      type="button"
                      className={`img-thumb ${activeImageSlot === slot.key ? 'active' : ''}`}
                      onClick={() => setActiveImageSlot(slot.key)}
                      title={slot.label}
                    >
                      {slotImageUrl ? (
                        <img src={resolveImageUrl(slotImageUrl)} alt={`${product.title} ${slot.label}`} />
                      ) : (
                        <span className="thumb-label">{slot.label}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* RIGHT: INFO */}
          <div>
            <div className="product-eyebrow">{product.eyebrow}</div>
            <div className="product-title">{product.title}</div>
            <div className="product-sub">{product.subtitle || product.description}</div>

            {/* Key Features */}
            <div className="detail-block">
              <div className="detail-block-head head-blue">◈ Key Features</div>
              <div className="detail-block-body">
                <ul className="feat-list">
                  {product.specs.sort((a: any, b: any) => (a.sort_order || 0) - (b.sort_order || 0)).map((spec: any) => (
                    <li key={spec.id}>{spec.label}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="meta-tags">
              {product.sku && <span className="meta-tag">SKU: {product.sku}</span>}
              {product.mpn && <span className="meta-tag">MPN: {product.mpn}</span>}
              {product.ean && <span className="meta-tag">EAN: {product.ean}</span>}
            </div>
          </div>
        </div>
      </section>

      {/* TABS */}
      <div className="tabs-wrap">
        <div className="tabs-inner">
          {showOverview && (
            <div className={`tab ${activeTab === 'overview' ? 'active' : ''}`} onClick={() => switchTab('overview')}>Overview</div>
          )}
          <div className={`tab ${activeTab === 'specs' ? 'active' : ''}`} onClick={() => switchTab('specs')}>Specifications</div>
          <div className={`tab ${activeTab === 'resources' ? 'active' : ''}`} onClick={() => switchTab('resources')}>Resources & Downloads</div>
          <div className={`tab ${activeTab === 'parts' ? 'active' : ''}`} onClick={() => switchTab('parts')}>Parts List</div>
        </div>
      </div>

      {/* RESOURCES & DOWNLOADS TAB */}
      {activeTab === 'resources' && (
        <div className="tab-content active">
          <div className="section-wrap">
            {downloads.length === 0 ? (
              <div className="downloads-empty-state">
                <div className="downloads-empty-mark">TV</div>
                <h3>No public downloads available</h3>
                <p>There are currently no visible files for this product. Check back later for updates.</p>
              </div>
            ) : null}
            {downloads.map((dl: any, idx: number) => {
              // Show section label if it's the first item or section changed
              const showSection = idx === 0 || dl.section !== downloads[idx - 1].section;
              return (
                <React.Fragment key={dl.id}>
                  {showSection && (
                    <div className="sec-label" style={{ marginTop: idx > 0 ? '36px' : '0' }}>
                      <span className="pill"></span>
                      {dl.section}
                    </div>
                  )}
                  <div className="dl-card">
                    <div className="dl-card-body">
                      <div className="dl-card-left">
                        <div className={`card-icon-wrap icon-${dl.icon_type || 'blue'}`}>⬡</div>
                        <div className="dl-info">
                          <div className="dl-meta-head">
                            <span className="dl-section-chip">{dl.section}</span>
                            {dl.version ? <span className="dl-version-chip">Version {dl.version}</span> : null}
                          </div>
                          <h3>{dl.title}</h3>
                          <p>{dl.description}</p>
                          <div className="tag-row">
                            {dl.release_date && <span className="dl-tag">Date: {dl.release_date}</span>}
                            {dl.size && <span className="dl-tag">Size: {dl.size}</span>}
                          </div>
                        </div>
                      </div>
                      <div className="dl-actions">
                        {dl.download_url ? (
                          <button className={`abtn abtn-${dl.icon_type || 'blue'}`} onClick={() => handleDownload(dl, product.model)}>
                            ⬇ Download
                          </button>
                        ) : (
                          <span style={{ fontSize: '12px', color: 'var(--text-mid)' }}>No file uploaded</span>
                        )}
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })}

            {/* Render driver form if Downloads tab is active */}
            
          </div>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {showOverview && activeTab === 'overview' && (
        <div className="tab-content active">
          <div className="section-wrap">
            <div className="specs-wrap">
              {overviewSections.map((sec: any) => (
                <React.Fragment key={sec.id}>
                  <div className={`specs-cat-head ${sec.color_accent || ''}`}>{sec.section_name}</div>
                  <table className="specs">
                    <tbody>
                      {sec.rows.map((row: any) => (
                        <tr key={row.id}>
                          <td>{row.label}</td>
                          <td>{row.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SPECIFICATIONS TAB */}
      {activeTab === 'specs' && (
        <div className="tab-content active">
          <div className="section-wrap">
            <div className="specs-wrap">
              {specsSections.map((sec: any) => (
                <React.Fragment key={sec.id}>
                  <div className={`specs-cat-head ${sec.color_accent || ''}`}>{sec.section_name}</div>
                  <table className="specs">
                    <tbody>
                      {sec.rows.map((row: any) => (
                        <tr key={row.id}>
                          <td>{row.label}</td>
                          <td>{row.value}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* PARTS LIST TAB */}
      {activeTab === 'parts' && (
        <div className="tab-content active">
          <div className="section-wrap">
            <div className="parts-wrap">
              <div className="parts-head">
                <span>Part No.</span>
                <span>Description</span>
                <span style={{ textAlign: 'center' }}>Included</span>
              </div>
              {parts.map((p: any) => (
                <div className="parts-row" key={p.id}>
                  <span className="pn">{p.part_number}</span>
                  <span className="desc">{p.description}</span>
                  <span className="inc">{p.included ? '✓' : ''}</span>
                </div>
              ))}
              {parts.length === 0 && <div style={{ padding: '20px', color: '#888' }}>No parts listed for this product.</div>}
            </div>
          </div>
        </div>
      )}

      <Footer />
    </>
  );
};

export default Specifications;
