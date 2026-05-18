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
            <li><a href="/">Server Boards</a></li>
            <li><a href="/">Workstation Boards</a></li>
            <li><a href="/">GPU Systems</a></li>
            <li><a href="/">Storage Servers</a></li>
          </ul>
        </div>
        <div className="footer-col">
          <h5>Company</h5>
          <ul>
            <li><a href="/">About Us</a></li>
            <li><a href="/">Blog</a></li>
            <li><a href="/">Careers</a></li>
            <li><a href="/">Press</a></li>
          </ul>
        </div>
        <div className="footer-col">
          <h5>Support</h5>
          <ul>
            <li><a href="/">Documentation</a></li>
            <li><a href="/">Contact Sales</a></li>
            <li><a href="/">Technical Support</a></li>
            <li><a href="/">Community</a></li>
          </ul>
        </div>
      </div>
      <div className="footer-bottom">
        <span>&copy; 2024 Tyrone Validation. All rights reserved.</span>
        <div style={{ display: 'flex', gap: '24px' }}>
          <a href="/">Privacy Policy</a>
          <a href="/">Terms of Service</a>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
