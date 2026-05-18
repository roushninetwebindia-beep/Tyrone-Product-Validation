# Tyrone Validation - React Frontend

A modern, fully responsive React-based frontend for Tyrone Validation enterprise server platforms. Built with TypeScript, Vite, and modular, reusable components.

## Project Structure

```
frontend/
├── src/
│   ├── components/
│   │   ├── Navigation/           # Responsive navigation bar
│   │   │   ├── Navigation.tsx
│   │   │   └── Navigation.css
│   │   ├── Hero/                 # Hero section with machine visualization
│   │   │   ├── Hero.tsx
│   │   │   ├── TowerSvg.tsx
│   │   │   └── Hero.css
│   │   ├── Ticker/               # Scrolling ticker component
│   │   │   ├── Ticker.tsx
│   │   │   └── Ticker.css
│   │   ├── Products/             # Products section container
│   │   │   ├── Products.tsx
│   │   │   └── Products.css
│   │   └── FeatureCard/          # Reusable feature card component
│   │       ├── FeatureCard.tsx
│   │       ├── FeatureCard.css
│   │       └── CardSvgs.tsx
│   ├── main.tsx                  # Main App component entry
│   ├── main.css                  # Global styles & animations
│   └── index.tsx                 # React DOM root
├── index.html                    # HTML entry point
├── package.json                  # Dependencies & scripts
├── tsconfig.json                 # TypeScript configuration
├── vite.config.ts               # Vite configuration
└── README.md                     # This file

```

## Features

### Responsive Design
- **Mobile First**: Optimized for all devices
- **Breakpoints**: 
  - Desktop: 1024px+
  - Tablet: 768px - 1023px
  - Mobile: 480px - 767px
  - Small Mobile: < 480px

### Components

#### Navigation
- Sticky navigation bar with mobile hamburger menu
- Responsive design with smooth animations
- Links to products and other sections

#### Hero Section
- Large hero banner with machine visualization
- Animated SVG tower graphic with LED effects
- Key statistics display
- Floating data labels with pulse animations
- Full-screen responsive layout

#### Ticker
- Continuous scrolling ticker with specs
- Pause on hover functionality
- Fully responsive with adjusted speeds

#### Feature Cards
- Reusable card component for product features
- Hover effects with glow animations
- Responsive grid layout (auto-fit)
- SVG graphics for each card type

#### Products Section
- Grid layout of feature cards
- Server Boards, Workstation Boards, GPU Systems, Storage Servers
- Responsive scaling from mobile to desktop

## Installation

```bash
# Install dependencies
npm install

# Run development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

## Development

### Available Scripts

- `npm run dev` - Start Vite development server on http://localhost:3000
- `npm run build` - Build optimized production bundle
- `npm run lint` - Run ESLint checks
- `npm run preview` - Preview production build

### Technologies

- **React 18** - UI library
- **TypeScript** - Type-safe JavaScript
- **Vite** - Lightning-fast build tool
- **CSS3** - Modern styling with animations
- **SVG** - Scalable graphics

## Styling Architecture

### CSS Organization
Each component has its own CSS file for modularity:
- Component styles are scoped with specific class names
- Global styles in `main.css`
- CSS variables for consistent theming

### Color Scheme
```css
--color-bg: #0a0805 (Dark background)
--color-text: #e8e6e0 (Main text)
--color-text-secondary: #888 (Secondary text)
--color-accent-red: #C8001A (Primary accent)
--color-accent-blue: #0066bb (Secondary accent)
--color-border: #3a3830 (Borders)
```

### Typography
- **Display Font**: Bebas Neue
- **Body Font**: Syne (400-800 weights)
- **Mono Font**: DM Mono (for technical text)

## Responsive Breakpoints

All components are optimized for:

### Desktop (1024px+)
- Full sidebar navigation
- Multi-column grids
- Large typography

### Tablet (768px - 1023px)
- Adaptive grid layouts
- Adjusted spacing
- Mobile-friendly navigation

### Mobile (480px - 767px)
- Single column layouts
- Hamburger menu
- Optimized touch targets

### Small Mobile (<480px)
- Minimal spacing
- Stacked layouts
- Reduced font sizes

## Animation & Effects

### Built-in Animations
- `fadeInUp` - Element entrance animation
- `glow` - Pulsing glow effect
- `scan` - Scanline effect
- `bounce` - Bouncing motion
- `pulse` - Pulse scaling animation
- `scroll` - Infinite scroll animation
- `float` - Floating movement

## Browser Support

- Chrome (latest)
- Firefox (latest)
- Safari (latest)
- Edge (latest)

## Performance Optimizations

- Code splitting with Vite
- Lazy component loading ready
- Optimized SVG assets
- CSS animations use GPU (transform/opacity)
- Smooth scrolling enabled

## Future Enhancements

- [ ] Add page transitions
- [ ] Implement lazy loading for images
- [ ] Add dark/light theme toggle
- [ ] Mobile gesture support
- [ ] Accessibility improvements
- [ ] Performance monitoring
- [ ] E-commerce integration

## Contributing

When adding new components:

1. Create component folder in `src/components/`
2. Include `.tsx` component file
3. Include `.css` styles file
4. Export from component index
5. Ensure mobile responsiveness
6. Add PropTypes/TypeScript types

## License

MIT License - Feel free to use this template for your projects.

## Support

For issues or questions, please create an issue in the repository.

---

Built with ❤️ for Tyrone Validation
