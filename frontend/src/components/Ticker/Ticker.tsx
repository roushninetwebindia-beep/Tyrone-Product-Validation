import React from 'react';
import './Ticker.css';

const Ticker: React.FC = () => {
  const items = [
    'DUAL XEON SCALABLE',
    'PCIe 5.0 × 8 SLOTS',
    '8TB DDR5 ECC MEMORY',
    '24 HOT-SWAP BAYS',
    'TITANIUM 96%+ PSU',
    'IPMI 2.0 MANAGEMENT',
    'NVME × 8 M.2 SLOTS',
    'INTEL C741 CHIPSET',
  ];

  return (
    <div className="ticker">
      <div className="ticker-track">
        {items.map((item, index) => (
          <div key={index} className="ticker-item">
            {item}
          </div>
        ))}
        {/* Repeat for seamless scroll */}
        {items.map((item, index) => (
          <div key={`repeat-${index}`} className="ticker-item">
            {item}
          </div>
        ))}
      </div>
    </div>
  );
};

export default Ticker;
