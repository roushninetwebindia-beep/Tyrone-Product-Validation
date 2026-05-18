import React from 'react';
import { Link } from 'react-router-dom';
import './Navigation.css';

const Navigation: React.FC = () => {
  return (
    <nav className="navbar">
      <Link to="/" className="nav-logo">
        <div className="nav-logo-mark">Tv</div>
        <span>Tyrone validation</span>
      </Link>
      <Link to="/products" className="nav-link">Products</Link>
    </nav>
  );
};

export default Navigation;
