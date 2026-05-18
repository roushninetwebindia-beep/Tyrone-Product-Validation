# Component Architecture Diagram

## Component Hierarchy

```
App (main.tsx)
│
├── Navigation
│   └── Navigation.css
│
├── Hero
│   ├── TowerSvg
│   └── Hero.css
│
├── Ticker
│   └── Ticker.css
│
└── Products
    ├── Products.css
    └── FeatureCard (x4 instances)
        ├── CardSvgs
        │   ├── ServerBoardSvg
        │   ├── WorkstationBoardSvg
        │   ├── GPUSystemSvg
        │   └── StorageServerSvg
        └── FeatureCard.css
```

## File Dependencies

```
index.tsx
  └── main.tsx (App)
       ├── Navigation.tsx
       │    └── Navigation.css
       ├── Hero.tsx
       │    ├── TowerSvg.tsx
       │    └── Hero.css
       ├── Ticker.tsx
       │    └── Ticker.css
       └── Products.tsx
            ├── FeatureCard.tsx
            │    ├── CardSvgs.tsx
            │    └── FeatureCard.css
            └── Products.css
```

## Responsive Styles

```
Global Styles (main.css)
├── CSS Variables (colors, fonts, transitions)
├── Global Animations
├── Responsive Utilities
└── Base Styles

Component Styles
├── Navigation.css (4 breakpoints)
├── Hero.css (4 breakpoints)
├── Ticker.css (4 breakpoints)
├── Products.css (4 breakpoints)
└── FeatureCard.css (4 breakpoints)
```

## Data Flow

```
Products Component
  ├── products[] array
  │    ├── { title, description, number, svg }
  │    ├── { title, description, number, svg }
  │    ├── { title, description, number, svg }
  │    └── { title, description, number, svg }
  │
  └── .map() → FeatureCard (reusable)
      ├── title prop
      ├── description prop
      ├── number prop
      ├── svgContent prop (CardSvgs)
      └── onClick prop
```

## CSS Breakpoints

```
┌─────────────────────────────────────────┐
│  Desktop (1024px+)                      │
│  - Full layout                          │
│  - Complete effects                     │
└─────────────────────────────────────────┘
         ↓ @media (max-width: 1024px)
┌─────────────────────────────────────────┐
│  Tablet (768px - 1023px)               │
│  - Adjusted layout                      │
│  - Reduced effects                      │
└─────────────────────────────────────────┘
         ↓ @media (max-width: 768px)
┌─────────────────────────────────────────┐
│  Mobile (480px - 767px)                │
│  - Single column                        │
│  - Mobile menu                          │
│  - Minimal effects                      │
└─────────────────────────────────────────┘
         ↓ @media (max-width: 480px)
┌─────────────────────────────────────────┐
│  Small Mobile (<480px)                 │
│  - Minimal layout                       │
│  - Essential only                       │
│  - No heavy animations                  │
└─────────────────────────────────────────┘
```

## Reusable Component Interface

### FeatureCard Props
```typescript
interface FeatureCardProps {
  title: string;           // "Server Boards"
  description: string;     // Feature description
  number: string;          // "01", "02", etc.
  svgContent: React.ReactNode;  // SVG component
  onClick?: () => void;    // Click handler
}
```

### CardSvgs Export
```typescript
export const ServerBoardSvg: React.FC = () => <svg>...</svg>
export const WorkstationBoardSvg: React.FC = () => <svg>...</svg>
export const GPUSystemSvg: React.FC = () => <svg>...</svg>
export const StorageServerSvg: React.FC = () => <svg>...</svg>
```

## Styling Cascade

```
main.css (Global)
  ├── Color variables
  ├── Font definitions
  ├── Animation keyframes
  └── Global utilities

Component.css (Scoped)
  ├── Component layout
  ├── Component-specific animations
  ├── Hover states
  └── Responsive breakpoints
      ├── Desktop styles
      ├── Tablet styles
      ├── Mobile styles
      └── Small mobile styles
```

## Animation Flow

```
Page Load
  └── Hero components appear (fadeInUp)
       ├── Ring pulses
       ├── Machine scans
       └── Labels float
  
  └── Feature cards appear (staggered fadeInUp)
       └── On hover → glow effect
  
  └── Ticker scrolls (infinite)
       └── On hover → pause
```

---

## How Components Work Together

1. **App** renders all main sections
2. **Navigation** provides site navigation
3. **Hero** showcases the main product with animations
4. **Ticker** displays key features in a loop
5. **Products** displays product categories using reusable **FeatureCard** component
6. **FeatureCard** renders with different **CardSvgs** components

Each component is independent but works together to create the full page experience.

---

## Adding New Components

### To add a new section:
1. Create `src/components/NewSection/NewSection.tsx`
2. Create `src/components/NewSection/NewSection.css`
3. Add responsive styles with breakpoints
4. Import and use in `main.tsx`

### To add new product cards:
1. Add SVG export to `CardSvgs.tsx`
2. Add product object to `products[]` in `Products.tsx`
3. Grid layout automatically handles the new card

---

**Total Components**: 6 main + reusable
**Total Files**: 30+
**Total Lines of Code**: 2000+
**Fully Responsive**: Yes ✅
**Production Ready**: Yes ✅
