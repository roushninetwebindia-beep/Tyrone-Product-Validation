import React from 'react';

export const ServerBoardSvg: React.FC = () => (
  <svg viewBox="0 0 260 200" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="10" width="240" height="180" rx="4" fill="#2a2820" stroke="#3a3830" strokeWidth="1" />
    <line x1="30" y1="40" x2="230" y2="40" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="30" y1="60" x2="230" y2="60" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="30" y1="80" x2="150" y2="80" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="40" y1="20" x2="40" y2="180" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="80" y1="20" x2="80" y2="130" stroke="#1a4a1a" strokeWidth="1" />
    
    {/* CPU socket */}
    <rect x="55" y="30" width="100" height="100" rx="2" fill="#1e1c18" stroke="#C8001A" strokeWidth="1.5" />
    <rect x="65" y="40" width="80" height="80" rx="1" fill="#2e2c28" stroke="#3a3830" strokeWidth="0.5" />
    <text x="105" y="83" textAnchor="middle" fill="#C8001A" fontFamily="monospace" fontSize="9" letterSpacing="1">
      server
    </text>
    <text x="105" y="96" textAnchor="middle" fill="#555" fontFamily="monospace" fontSize="7">
      Boards
    </text>
    
    {/* DIMM slots */}
    <rect x="170" y="25" width="12" height="75" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="185" y="25" width="12" height="75" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
    <rect x="200" y="25" width="12" height="75" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
    <rect x="215" y="25" width="12" height="75" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
    
    {/* PCIe slots */}
    <rect x="25" y="140" width="205" height="8" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.5" />
    <rect x="25" y="152" width="205" height="8" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.5" />
    <rect x="25" y="164" width="205" height="8" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
    
    {/* IO ports */}
    <rect x="10" y="110" width="35" height="60" rx="0" fill="#252320" stroke="#3a3830" strokeWidth="0.5" />
    <rect x="14" y="115" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
    <rect x="14" y="128" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
    <rect x="14" y="141" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
    <rect x="14" y="154" width="27" height="10" rx="0.5" fill="#1a1a1a" stroke="#444" strokeWidth="0.5" />
    
    {/* Power LED */}
    <circle cx="230" cy="170" r="4" fill="#C8001A" opacity="0.9">
      <animate attributeName="opacity" values="0.9;0.3;0.9" dur="2s" repeatCount="indefinite" />
    </circle>
    <circle cx="220" cy="170" r="4" fill="#0066bb" opacity="0.7">
      <animate attributeName="opacity" values="0.7;1;0.7" dur="1.5s" repeatCount="indefinite" />
    </circle>
  </svg>
);

export const WorkstationBoardSvg: React.FC = () => (
  <svg viewBox="0 0 260 200" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="10" width="240" height="180" rx="4" fill="#2a2820" stroke="#3a3830" strokeWidth="1" />
    <line x1="30" y1="40" x2="230" y2="40" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="30" y1="60" x2="230" y2="60" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="30" y1="80" x2="150" y2="80" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="40" y1="20" x2="40" y2="180" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="80" y1="20" x2="80" y2="130" stroke="#1a4a1a" strokeWidth="1" />
    
    {/* CPU socket PRO */}
    <rect x="75" y="40" width="80" height="80" rx="2" fill="#1e1c18" stroke="#0066bb" strokeWidth="1.5" />
    <rect x="85" y="50" width="60" height="60" rx="1" fill="#2e2c28" stroke="#3a3830" strokeWidth="0.5" />
    <text x="115" y="85" textAnchor="middle" fill="#0066bb" fontFamily="monospace" fontSize="8" letterSpacing="1">
      workstation
    </text>
    
    {/* DIMM slots */}
    <rect x="170" y="35" width="12" height="70" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.8" />
    <rect x="185" y="35" width="12" height="70" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.8" />
    <rect x="200" y="35" width="12" height="70" rx="1" fill="#333" stroke="#3a3830" strokeWidth="0.5" />
    
    {/* Thunderbolt ports */}
    <circle cx="45" cy="150" r="4" fill="none" stroke="#0066bb" strokeWidth="1" />
    <circle cx="65" cy="150" r="4" fill="none" stroke="#0066bb" strokeWidth="1" />
    <text x="50" y="170" textAnchor="middle" fill="#0066bb" fontFamily="monospace" fontSize="6">
      Thunderbolt
    </text>
    
    {/* PCIe slots */}
    <rect x="25" y="140" width="205" height="8" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.5" />
    <rect x="25" y="152" width="205" height="8" rx="1" fill="#333" stroke="#0066bb" strokeWidth="0.5" />
    
    {/* Power LED */}
    <circle cx="230" cy="170" r="4" fill="#0066bb" opacity="0.9">
      <animate attributeName="opacity" values="0.9;0.3;0.9" dur="2s" repeatCount="indefinite" />
    </circle>
    <circle cx="220" cy="170" r="4" fill="#0066bb" opacity="0.7">
      <animate attributeName="opacity" values="0.7;1;0.7" dur="1.5s" repeatCount="indefinite" />
    </circle>
  </svg>
);

export const GPUSystemSvg: React.FC = () => (
  <svg viewBox="0 0 260 200" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="10" width="240" height="180" rx="4" fill="#2a2820" stroke="#3a3830" strokeWidth="1" />
    <line x1="30" y1="40" x2="230" y2="40" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="30" y1="60" x2="230" y2="60" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="30" y1="80" x2="150" y2="80" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="40" y1="20" x2="40" y2="180" stroke="#1a4a1a" strokeWidth="1" />
    <line x1="80" y1="20" x2="80" y2="130" stroke="#1a4a1a" strokeWidth="1" />
    
    {/* GPU slots - 5 PCIe slots */}
    <rect x="20" y="30" width="220" height="20" rx="1" fill="#333" stroke="#0066bb" strokeWidth="1" />
    <rect x="20" y="55" width="220" height="20" rx="1" fill="#333" stroke="#0066bb" strokeWidth="1" />
    <rect x="20" y="80" width="220" height="20" rx="1" fill="#333" stroke="#0066bb" strokeWidth="1" />
    <rect x="20" y="105" width="220" height="20" rx="1" fill="#333" stroke="#0066bb" strokeWidth="1" />
    <rect x="20" y="130" width="220" height="20" rx="1" fill="#333" stroke="#0066bb" strokeWidth="1" />
    
    {/* GPU label */}
    <text x="130" y="160" textAnchor="middle" fill="#0066bb" fontFamily="monospace" fontSize="9" letterSpacing="1">
      GPU systems
    </text>
    
    {/* Power LED */}
    <circle cx="230" cy="180" r="4" fill="#0066bb" opacity="0.9">
      <animate attributeName="opacity" values="0.9;0.3;0.9" dur="2s" repeatCount="indefinite" />
    </circle>
    <circle cx="215" cy="180" r="4" fill="#0066bb" opacity="0.7">
      <animate attributeName="opacity" values="0.7;1;0.7" dur="1.5s" repeatCount="indefinite" />
    </circle>
  </svg>
);

export const StorageServerSvg: React.FC = () => (
  <svg viewBox="0 0 260 200" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect x="10" y="10" width="240" height="180" rx="4" fill="#2a2820" stroke="#3a3830" strokeWidth="1" />
    
    {/* Drive bay enclosure - 12 bays (3x4 grid) */}
    <rect x="25" y="25" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="80" y="25" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="135" y="25" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="190" y="25" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    
    {/* Row 2 */}
    <rect x="25" y="60" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="80" y="60" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="135" y="60" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="190" y="60" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    
    {/* Row 3 */}
    <rect x="25" y="95" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="80" y="95" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="135" y="95" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    <rect x="190" y="95" width="50" height="30" rx="1" fill="#333" stroke="#C8001A" strokeWidth="0.8" />
    
    {/* Redundancy indicator */}
    <text x="130" y="160" textAnchor="middle" fill="#C8001A" fontFamily="monospace" fontSize="8" letterSpacing="1">
      Storage server
    </text>
    
    {/* Power LED */}
    <circle cx="230" cy="180" r="4" fill="#C8001A" opacity="0.9">
      <animate attributeName="opacity" values="0.9;0.3;0.9" dur="2s" repeatCount="indefinite" />
    </circle>
    <circle cx="215" cy="180" r="4" fill="#0066bb" opacity="0.7">
      <animate attributeName="opacity" values="0.7;1;0.7" dur="1.5s" repeatCount="indefinite" />
    </circle>
  </svg>
);
