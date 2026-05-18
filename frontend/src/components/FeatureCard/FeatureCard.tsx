import React from 'react';
import './FeatureCard.css';

interface FeatureCardProps {
  title: string;
  description: string;
  number: string;
  svgContent: React.ReactNode;
  onClick?: () => void;
}

const FeatureCard: React.FC<FeatureCardProps> = ({
  title,
  description,
  number,
  svgContent,
  onClick,
}) => {
  return (
    <div className="feature-card" onClick={onClick} role="button" tabIndex={0}>
      <div className="feature-svg-container">{svgContent}</div>
      <h3 className="feature-title">{title}</h3>
      <p className="feature-description">{description}</p>
      <div className="feature-num">{number}</div>
    </div>
  );
};

export default FeatureCard;
