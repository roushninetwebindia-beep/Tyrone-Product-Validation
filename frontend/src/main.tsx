import React from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Navigation from './components/Navigation/Navigation';
import Hero from './components/Hero/Hero';
import Ticker from './components/Ticker/Ticker';
import ProductsSection from './components/Products/Products';
import ProductsPage from './pages/Products/Products';
import Specifications from './pages/Specifications/Specifications';
import Admin from './pages/Admin/Admin';
import Footer from './components/Footer/Footer';
//@ts-ignore
import './main.css';

const Home: React.FC = () => {
  return (
    <div className="app-container">
      <Navigation />
      <Hero />
      <Ticker />
      <ProductsSection />
      <Footer />
    </div>
  );
};

const App: React.FC = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/products" element={<ProductsPage />} />
        <Route path="/products/:category" element={<ProductsPage />} />
        <Route path="/specifications/:productId" element={<Specifications />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
