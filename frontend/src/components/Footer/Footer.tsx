import React from 'react';
import './Footer.css';

const Footer: React.FC = () => {
  return (
    <footer className="footer">
      <div className="footer-grid">
        <div className="footer-col">
          <div className="footer-logo">
            <div className="mark">Tv</div>
            Tyrone
          </div>
          <p>Enterprise-grade computing solutions for the world's most demanding workloads.</p>
        </div>
        <div className="footer-col">
          <h5>Products</h5>
          <ul>
            <li><a href="/products/server-boards">Server Boards</a></li>
            <li><a href="/products/workstation-boards">Workstation Boards</a></li>
            <li><a href="/products/gpu-systems">GPU Systems</a></li>
            <li><a href="/products/storage-servers">Storage Servers</a></li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        <span>&copy; 2026 Tyrone Validation. All rights reserved.</span>
      </div>
    </footer>
  );
};

export default Footer;
