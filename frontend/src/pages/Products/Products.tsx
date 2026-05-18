import React, { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import './Products.css';
import ProductCard from './ProductCard';
import Sidebar from './Sidebar';
import Navigation from '../../components/Navigation/Navigation';
import Footer from '../../components/Footer/Footer';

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

const Categories = ['All', 'Server Boards', 'Workstation Boards', 'GPU Systems', 'Storage Servers'];

const Products: React.FC = () => {
  const { category } = useParams<{ category?: string }>();

  const categoryMap: { [key: string]: string } = {
    'server-boards': 'Server Boards',
    'workstation-boards': 'Workstation Boards',
    'gpu-systems': 'GPU Systems',
    'storage-servers': 'Storage Servers',
  };

  const displayCategory = category ? categoryMap[category] || 'All' : 'All';
  const [selectedCategory, setSelectedCategory] = useState(displayCategory);
  const [searchQuery, setSearchQuery] = useState('');

  const [PRODUCTS, setPRODUCTS] = useState<Product[]>([]);
  const [visibleCards, setVisibleCards] = useState<boolean[]>([]);

  // Normalize URL -> state
  useEffect(() => {
    setSelectedCategory(displayCategory);
  }, [displayCategory]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [displayCategory]);

  // Fetch products from backend (server-side filtering)
  const fetchProducts = async (categoryParam?: string) => {
    try {
      let url = `${window.location.hostname === 'localhost' ? 'http://localhost' : `http://${window.location.hostname}`}:8000/products/`;
      if (categoryParam && categoryParam !== 'All') {
        url += `?category=${encodeURIComponent(categoryParam)}`;
      }
      const res = await fetch(url);
      const data = await res.json();
      const formatted = data.map((p: any) => ({
        ...p,
        specs: p.specs.sort((a: any, b: any) => a.sort_order - b.sort_order).map((s: any) => s.label)
      }));
      setPRODUCTS(formatted);
    } catch (err) {
      console.error('Error fetching products:', err);
    }
  };

  // Load whenever the selected category changes
  useEffect(() => {
    fetchProducts(selectedCategory);
  }, [selectedCategory]);

  // Filter products based on search query
  const filteredProducts = useMemo(
    () =>
      PRODUCTS.filter((product) =>
        product.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        product.model.toLowerCase().includes(searchQuery.toLowerCase())
      ),
    [PRODUCTS, searchQuery]
  );

  const categoryCounts = useMemo(
    () =>
      Categories.reduce<Record<string, number>>((acc, category) => {
        acc[category] =
          category === 'All' ? PRODUCTS.length : PRODUCTS.filter((product) => product.category === category).length;
        return acc;
      }, {}),
    [PRODUCTS]
  );

  // Animate visible cards aligned to the fetched list
  useEffect(() => {
    const timers: number[] = [];

    if (filteredProducts.length > 0) {
      setVisibleCards(new Array(filteredProducts.length).fill(false));
      filteredProducts.forEach((_, index) => {
        const timer = window.setTimeout(() => {
          setVisibleCards((prev) => {
            const newArr = [...prev];
            newArr[index] = true;
            return newArr;
          });
        }, index * 60);
        timers.push(timer);
      });
    } else {
      setVisibleCards([]);
    }

    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [filteredProducts]);



  return (
    <>
      <Navigation />
      <div className="products-page">
        {/* PAGE HEADER */}
        <div className="page-header">
          <div className="breadcrumb">
            <a href="/">Home</a>
            <span>/</span>
            <span>Products</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <h1>
                OUR <em>PRODUCTS</em>
              </h1>
              <p>
                Enterprise-grade server boards, GPU systems, storage platforms, and workstation solutions engineered for
                the most demanding workloads.
              </p>
            </div>
          </div>
        </div>

        {/* CATEGORY TABS */}
        <div className="category-bar">
          <div className="category-bar-inner">
            {Categories.map((cat) => (
              <button
                key={cat}
                className={`cat-tab ${selectedCategory === cat ? 'active' : ''}`}
                onClick={() => setSelectedCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* SEARCH ROW */}
        <div className="search-row">
          <div className="search-bar">
            <input
              type="text"
              className="search-input"
              placeholder="Search by title or model..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <span className="search-icon">🔍</span>
          </div>
          <span className="results-count">{filteredProducts.length} Products</span>
        </div>

        {/* PRODUCTS LAYOUT */}
        <div className="products-layout">
          {/* SIDEBAR */}
          <Sidebar
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            counts={categoryCounts}
          />


          {/* PRODUCT GRID */}
          <div className={`product-grid ${filteredProducts.length === 1 ? 'single' : ''}`}>
            {filteredProducts.map((product, index) => (
              <ProductCard key={product.id} product={product} visible={visibleCards[index]} />
            ))}
          </div>
        </div>
      </div>
      {/* FOOTER */}
      <Footer />
    </>
  );
};

export default Products;
