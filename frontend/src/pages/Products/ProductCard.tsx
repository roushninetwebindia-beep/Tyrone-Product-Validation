import React from 'react';
import { useNavigate } from 'react-router-dom';
import { getApiUrl } from '../Admin/api';
import './ProductCard.css';

interface Product {
  id: number;
  title: string;
  model: string;
  category: string;
  description: string;
  image_url?: string | null;
  specs: string[];
  badge?: string;
  featured?: boolean;
}

interface ProductCardProps {
  product: Product;
  visible: boolean;
}

const resolveImageUrl = (imageUrl?: string | null) => {
  if (!imageUrl) return '';
  return imageUrl.startsWith('http') ? imageUrl : `${getApiUrl()}${imageUrl}`;
};

const ProductCard: React.FC<ProductCardProps> = ({ product, visible }) => {
  const navigate = useNavigate();

  const getBadgeClass = (badge?: string) => {
    if (!badge) return '';
    if (badge === 'NEW') return 'badge-new';
    if (badge === 'AI READY') return 'badge-ai';
    if (badge === 'BESTSELLER') return 'badge-hot';
    return 'badge-eol';
  };

  const handleViewSpecs = () => {
    navigate(`/specifications/${product.id}`);
  };

  const handleCardKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      handleViewSpecs();
    }
  };

  return (
    <div
      className={`product-card ${product.featured ? 'featured' : ''} ${visible ? 'visible' : ''}`}
      role="link"
      tabIndex={0}
      onClick={handleViewSpecs}
      onKeyDown={handleCardKeyDown}
    >
      <div className="card-visual">
        {product.badge && <div className={`card-badge ${getBadgeClass(product.badge)}`}>{product.badge}</div>}
        {product.image_url ? (
          <img className="card-image" src={resolveImageUrl(product.image_url)} alt={product.title} />
        ) : (
          <svg viewBox="0 0 260 200" width="180" height="200" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="10" y="10" width="240" height="180" rx="4" fill="#2a2820" stroke="#3a3830" strokeWidth="1" />
            <line x1="30" y1="40" x2="230" y2="40" stroke="#1a4a1a" strokeWidth="1" />
            <line x1="30" y1="60" x2="230" y2="60" stroke="#1a4a1a" strokeWidth="1" />
            <line x1="30" y1="80" x2="150" y2="80" stroke="#1a4a1a" strokeWidth="1" />
            <line x1="40" y1="20" x2="40" y2="180" stroke="#1a4a1a" strokeWidth="1" />
            <line x1="80" y1="20" x2="80" y2="130" stroke="#1a4a1a" strokeWidth="1" />
            <rect x="55" y="30" width="100" height="100" rx="2" fill="#1e1c18" stroke="#C8001A" strokeWidth="1.5" />
            <rect x="65" y="40" width="80" height="80" rx="1" fill="#2e2c28" stroke="#3a3830" strokeWidth="0.5" />
            <text
              x="105"
              y="83"
              textAnchor="middle"
              fill="#C8001A"
              fontFamily="monospace"
              fontSize="9"
              letterSpacing="1"
            >
              LGA4677
            </text>
            <text x="105" y="96" textAnchor="middle" fill="#555" fontFamily="monospace" fontSize="7">
              SP5 SOCKET
            </text>
            <rect x="170" y="25" width="12" height="75" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
            <rect x="185" y="25" width="12" height="75" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
            <rect x="200" y="25" width="12" height="75" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
            <rect x="215" y="25" width="12" height="75" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
            <rect x="25" y="140" width="205" height="8" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.5" />
            <rect x="25" y="152" width="205" height="8" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.5" />
            <rect x="25" y="164" width="205" height="8" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
            <rect x="10" y="110" width="35" height="60" rx="0" fill="#252320" stroke="#3a3830" strokeWidth="0.5" />
            <rect x="14" y="115" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
            <rect x="14" y="128" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
            <rect x="14" y="141" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
            <rect x="14" y="154" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
            <circle cx="230" cy="170" r="4" fill="#C8001A" opacity="0.9" />
            <circle cx="220" cy="170" r="4" fill="#0066bb" opacity="0.7" />
          </svg>
        )}
      </div>
      <div className="card-body">
        <div className="card-category">{product.category}</div>
        <div className="card-name">{product.title}</div>
        <div className="card-model">Model: {product.model}</div>
        <div className="card-desc">{product.description}</div>
        <div className="card-specs">
          {product.specs.map((spec, idx) => (
            <span key={idx} className="spec-chip">
              {spec}
            </span>
          ))}
        </div>
        <div className="card-footer">
          <button type="button" className="card-cta" onClick={handleViewSpecs}>
            View Specifications
          </button>
          <button type="button" className="card-compare" onClick={(event) => event.stopPropagation()}>
            + Compare
          </button>
        </div>
      </div>
    </div>
  );
};

export default ProductCard;
