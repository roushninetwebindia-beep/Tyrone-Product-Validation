import React from 'react';
import { Link } from 'react-router-dom';
import './Products.css';
import FeatureCard from '../FeatureCard/FeatureCard';
import {
  ServerBoardSvg,
  WorkstationBoardSvg,
  GPUSystemSvg,
  StorageServerSvg,
} from '../FeatureCard/CardSvgs';

const Products: React.FC = () => {
  const categoryRoutes: { [key: string]: string } = {
    'Server Boards': 'server-boards',
    'Workstation Boards': 'workstation-boards',
    'GPU Systems': 'gpu-systems',
    'Storage Servers': 'storage-servers',
  };

  const products = [
    {
      title: 'Server Boards',
      description:
        'Enterprise-grade server motherboards supporting dual Xeon processors with DDR5 memory, PCIe 5.0, and advanced management features.',
      number: '01',
      svg: <ServerBoardSvg />,
    },
    {
      title: 'Workstation Boards',
      description:
        'Professional workstation platforms for 3D design, rendering, and content creation with premium performance and reliability.',
      number: '02',
      svg: <WorkstationBoardSvg />,
    },
    {
      title: 'GPU Systems',
      description:
        'Purpose-built for AI training and inference with multiple PCIe 5.0 slots supporting high-end GPU accelerators and maximum bandwidth.',
      number: '03',
      svg: <GPUSystemSvg />,
    },
    {
      title: 'Storage Servers',
      description:
        'Enterprise storage solutions with hot-swap drive bays, redundant power, and IPMI 2.0 management for maximum uptime.',
      number: '04',
      svg: <StorageServerSvg />,
    },
  ];

  return (
    <section id="products" className="products-section">
      <div className="products-container">
        <div className="section-header">
          <div className="section-tag">Explore</div>
          <h2 className="section-title">Products</h2>
        </div>

        <div className="features-grid">
          {products.map((product, index) => (
            <Link
              key={index}
              to={`/products/${categoryRoutes[product.title]}`}
              style={{ textDecoration: 'none', cursor: 'pointer' }}
            >
              <FeatureCard
                title={product.title}
                description={product.description}
                number={product.number}
                svgContent={product.svg}
                onClick={() => {}}
              />
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
};

export default Products;
