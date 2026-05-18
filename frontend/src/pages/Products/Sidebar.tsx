import React from 'react';
//@ts-ignore
import './Sidebar.css';

const Categories = ['All', 'Server Boards', 'Workstation Boards', 'GPU Systems', 'Storage Servers'];

interface SidebarProps {
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
  counts: Record<string, number>;
}

const Sidebar: React.FC<SidebarProps> = ({ selectedCategory, onSelectCategory, counts }) => {
  return (
    <aside className="sidebar">
      <div className="sidebar-section">
        <div className="sidebar-title">Categories</div>
        {Categories.map((category) => (
          <button
            key={category}
            type="button"
            className={`sidebar-link ${selectedCategory === category ? 'active' : ''}`}
            onClick={() => onSelectCategory(category)}
          >
            {category}
            <span className="count">{counts[category] ?? 0}</span>
          </button>
        ))}
      </div>
    </aside>
  );
};

export default Sidebar;
