# Developer Guide - Tyrone Validation React Frontend

## Quick Start

```bash
# 1. Navigate to frontend folder
cd frontend

# 2. Install dependencies
npm install

# 3. Start development server
npm run dev

# 4. Open browser to http://localhost:3000
```

---

## Project Structure Explained

### **src/components/**
Each component folder contains:
- `ComponentName.tsx` - React component with logic
- `ComponentName.css` - Component styles with responsive design

### **src/styles/**
Centralized styles (currently using component-level CSS)

### **src/main.tsx**
Main App component that imports and renders all sections

### **src/main.css**
Global styles, CSS variables, and global animations

### **src/index.tsx**
React DOM root - renders the App into `#root` div

---

## Working with Components

### **Navigation Component**
**Location**: `src/components/Navigation/`

```tsx
import Navigation from './components/Navigation/Navigation';

// Features:
// - Sticky positioning
// - Mobile hamburger menu
// - Responsive links
// - Smooth animations
```

**Props**: None (uses internal state)

**Customization**:
```css
/* In Navigation.css */
--logo-size: 40px;          /* Change logo size */
--menu-gap: 3rem;           /* Change menu spacing */
--accent-red: #C8001A;      /* Change accent color */
```

---

### **Hero Component**
**Location**: `src/components/Hero/`

```tsx
import Hero from './components/Hero/Hero';

// Features:
// - Full-screen hero section
// - Animated background grid
// - SVG machine visualization
// - Statistics display
// - Data labels with animations
```

**Props**: None (internal content)

**Customize**:
```tsx
// In Hero.tsx - modify the hero content:
<h1 className="hero-title">YOUR TITLE HERE</h1>
<p className="hero-desc">Your description</p>

// Update stats array
<div className="stat-num">NEW VALUE</div>
```

**SVG Animations**:
```tsx
// In TowerSvg.tsx - modify animations
<animate attributeName="opacity" 
         values="0.9;0.3;0.9" 
         dur="2s"           // Change speed
         repeatCount="indefinite" />
```

---

### **Ticker Component**
**Location**: `src/components/Ticker/`

```tsx
import Ticker from './components/Ticker/Ticker';

// Features:
// - Continuous scrolling
// - Pause on hover
// - Auto-repeating items
// - Responsive speeds
```

**Props**: None (uses internal items array)

**Customize Items**:
```tsx
// In Ticker.tsx
const items = [
  'YOUR ITEM 1',
  'YOUR ITEM 2',
  // ... more items
];
```

**Animation Speed**:
```css
/* In Ticker.css */
@keyframes scroll {
  animation: scroll 20s linear infinite;  /* Change 20s */
}
```

---

### **FeatureCard Component** (Reusable)
**Location**: `src/components/FeatureCard/`

```tsx
import FeatureCard from '../FeatureCard/FeatureCard';

// Usage:
<FeatureCard
  title="Server Boards"
  description="Enterprise-grade servers..."
  number="01"
  svgContent={<ServerBoardSvg />}
  onClick={() => handleClick()}
/>
```

**Props Interface**:
```typescript
interface FeatureCardProps {
  title: string;
  description: string;
  number: string;
  svgContent: React.ReactNode;
  onClick?: () => void;
}
```

**Reuse Example**:
```tsx
// Create new card type
const products = [
  {
    title: 'New Product',
    description: 'Product description',
    number: '05',
    svg: <NewProductSvg />,
  },
];

// Map through and render
{products.map((product, i) => (
  <FeatureCard
    key={i}
    title={product.title}
    description={product.description}
    number={product.number}
    svgContent={product.svg}
  />
))}
```

---

### **Products Component**
**Location**: `src/components/Products/`

```tsx
import Products from './components/Products/Products';

// Features:
// - Product grid layout
// - Responsive columns
// - Uses FeatureCard component
// - Section header with tag
```

**Props**: None (internal data)

**Add New Product**:
```tsx
// In Products.tsx
const products = [
  // ... existing products
  {
    title: 'New Product',
    description: 'New product description',
    number: '05',
    svg: <NewProductSvg />,
  },
];
```

**Create New SVG**:
```tsx
// In CardSvgs.tsx
export const NewProductSvg: React.FC = () => (
  <svg viewBox="0 0 260 200" fill="none">
    {/* Your SVG content */}
  </svg>
);
```

---

## Responsive Design Guidelines

### **Breakpoints**

```css
/* Desktop (no media query needed) */
.component {
  font-size: 1.5rem;
  grid-template-columns: repeat(2, 1fr);
}

/* Tablet */
@media (max-width: 1024px) {
  .component {
    font-size: 1.3rem;
    grid-template-columns: 1fr;
  }
}

/* Mobile */
@media (max-width: 768px) {
  .component {
    font-size: 1rem;
    padding: 1rem;
  }
}

/* Small Mobile */
@media (max-width: 480px) {
  .component {
    font-size: 0.9rem;
    padding: 0.5rem;
  }
}
```

### **Responsive Utilities**

```css
/* Flexible container */
.container {
  width: 100%;
  max-width: 1400px;
  margin: 0 auto;
  padding: 0 2rem;
}

/* Responsive grid */
.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 2rem;
}

/* Responsive text */
.text {
  font-size: clamp(0.9rem, 2vw, 1.5rem);
}
```

---

## Styling Best Practices

### **Use CSS Variables**

```css
/* Define in main.css */
:root {
  --color-primary: #C8001A;
  --color-text: #e8e6e0;
  --spacing-base: 1rem;
  --transition-speed: 0.3s;
}

/* Use in components */
.button {
  color: var(--color-primary);
  padding: var(--spacing-base);
  transition: var(--transition-speed);
}
```

### **Organize CSS**

```css
/* ── COMPONENT NAME ── */
.component { }

/* ── SUBCOMPONENT ── */
.component-sub { }

/* ── RESPONSIVE ── */
@media (max-width: 768px) { }
```

### **Scoped Class Names**

```css
/* Good - specific to component */
.navigation-link { }
.hero-title { }
.feature-card { }

/* Avoid - too generic */
.link { }
.title { }
.card { }
```

---

## Animation Guide

### **Global Animations**

Available in `main.css`:
- `fadeInUp` - Entrance animation
- `glow` - Pulsing effect
- `scan` - Scanline effect
- `bounce` - Bouncing motion
- `pulse` - Pulse scaling
- `scroll` - Infinite scroll

**Usage**:
```css
.element {
  animation: fadeInUp 0.6s ease-out;
}

.element:hover {
  animation: glow 2s ease-in-out infinite;
}
```

### **Create Custom Animation**

```css
@keyframes customAnimation {
  0% {
    opacity: 0;
    transform: translateY(-20px);
  }
  50% {
    opacity: 0.5;
  }
  100% {
    opacity: 1;
    transform: translateY(0);
  }
}

.element {
  animation: customAnimation 1s ease-out forwards;
}
```

### **SVG Animations**

```tsx
<animate
  attributeName="opacity"      // What to animate
  values="0.9;0.3;0.9"        // Start → middle → end values
  dur="2s"                     // Duration
  repeatCount="indefinite"     // Loop infinitely
/>

<animate
  attributeName="transform"
  values="rotate(0deg); rotate(360deg)"
  dur="3s"
  repeatCount="indefinite"
/>
```

---

## TypeScript Usage

### **Component with Props**

```typescript
interface ButtonProps {
  text: string;
  onClick: () => void;
  disabled?: boolean;
  variant?: 'primary' | 'secondary';
}

const Button: React.FC<ButtonProps> = ({ text, onClick, disabled = false, variant = 'primary' }) => {
  return (
    <button onClick={onClick} disabled={disabled} className={`button-${variant}`}>
      {text}
    </button>
  );
};
```

### **State with Types**

```typescript
import { useState } from 'react';

interface MenuState {
  isOpen: boolean;
  activeItem: string | null;
}

const Component: React.FC = () => {
  const [menu, setMenu] = useState<MenuState>({
    isOpen: false,
    activeItem: null,
  });

  return <div>{/* ... */}</div>;
};
```

---

## Performance Tips

### **Optimize Images/SVGs**
```tsx
// Load SVG as component
import { ReactComponent as Logo } from './logo.svg';

// SVG inline for small graphics
<svg width="50" height="50">{/* ... */}</svg>
```

### **Memoize Components**
```tsx
import { memo } from 'react';

const FeatureCard = memo(({ title, description }: Props) => {
  return <div>{title}</div>;
});
```

### **Lazy Load**
```tsx
import { lazy, Suspense } from 'react';

const HeavyComponent = lazy(() => import('./HeavyComponent'));

<Suspense fallback={<div>Loading...</div>}>
  <HeavyComponent />
</Suspense>
```

---

## Testing

### **Run Tests** (when setup):
```bash
npm test
```

### **Test Component**
```typescript
import { render, screen } from '@testing-library/react';
import Navigation from './Navigation';

test('renders navigation links', () => {
  render(<Navigation />);
  expect(screen.getByText('Products')).toBeInTheDocument();
});
```

---

## Deployment

### **Build for Production**
```bash
npm run build
```

Output: `dist/` folder ready for deployment

### **Deploy Options**
- Vercel: Push to GitHub, auto-deploy
- Netlify: Connect repo, auto-deploy
- AWS S3 + CloudFront: `npm run build` → S3
- Traditional hosting: Upload `dist/` folder via FTP

---

## Common Tasks

### **Change Color Scheme**
```css
/* In main.css */
:root {
  --color-accent-red: #FF0000;
  --color-accent-blue: #0066FF;
  /* ... */
}
```

### **Adjust Breakpoints**
```css
/* Change responsive breakpoints in component CSS files */
@media (max-width: 1024px) { }  /* Desktop to tablet */
@media (max-width: 768px) { }   /* Tablet to mobile */
@media (max-width: 480px) { }   /* Mobile to small mobile */
```

### **Add New Font**
```html
<!-- In index.html -->
<link href="https://fonts.googleapis.com/css2?family=YourFont:wght@400;700&display=swap" rel="stylesheet">

<!-- In main.css -->
:root {
  --font-custom: 'YourFont', sans-serif;
}
```

### **Create New Component**
```bash
# 1. Create folder
mkdir src/components/NewComponent

# 2. Create files
touch src/components/NewComponent/NewComponent.tsx
touch src/components/NewComponent/NewComponent.css

# 3. Add to main.tsx imports and render
```

---

## Debugging

### **Dev Tools**
```bash
# React DevTools Chrome Extension
# Open DevTools → Components tab

# Inspect elements
Right-click → Inspect Element

# Check console for errors
F12 → Console tab
```

### **Common Issues**

**Styles not applying**:
- Check class name in JSX matches CSS
- Verify CSS file is imported
- Clear browser cache

**Responsive not working**:
- Check @media query syntax
- Verify breakpoint values
- Test with DevTools device emulation

**Animation not smooth**:
- Use `transform` and `opacity` properties
- Avoid animating `width`/`height`
- Use GPU acceleration: `will-change: transform`

---

## Resources

- [React Documentation](https://react.dev)
- [TypeScript Handbook](https://www.typescriptlang.org/docs)
- [Vite Guide](https://vitejs.dev/guide)
- [MDN CSS Documentation](https://developer.mozilla.org/en-US/docs/Web/CSS)
- [Can I Use](https://caniuse.com) - Browser compatibility

---

## Support & Contribution

- Report bugs in the repository
- Submit pull requests with improvements
- Follow component structure for consistency
- Update documentation when adding features

---

## License

MIT License - Feel free to use, modify, and distribute this code.

---

**Happy Coding!** 🚀
