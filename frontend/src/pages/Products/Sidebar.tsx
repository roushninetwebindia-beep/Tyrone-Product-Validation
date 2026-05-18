import React from 'react';
//@ts-ignore
import './Sidebar.css';

const Categories = ['All', 'Server Boards', 'Workstation Boards', 'GPU Systems', 'Storage Servers'];

const Sidebar: React.FC = () => {
  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <div className="sidebar-title">Categories</div>
        {Categories.map((c) => (
          <button key={c} className="sidebar-link">
            {c}
            <span className="count">{c === 'All' ? ' ' : '•'}</span>
          </button>
        ))}
      </div>
    </aside>
  );
};

export default Sidebar;
