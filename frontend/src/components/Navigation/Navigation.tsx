import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { TICKETING_TOKEN_KEY } from '../../pages/Validation/dailyTasksApi';
import './Navigation.css';

const Navigation: React.FC = () => {
  const location = useLocation();
  const [isSignedIn, setIsSignedIn] = useState(
    () => Boolean(window.localStorage.getItem(TICKETING_TOKEN_KEY))
  );

  useEffect(() => {
    const syncSignInState = () => {
      setIsSignedIn(Boolean(window.localStorage.getItem(TICKETING_TOKEN_KEY)));
    };

    syncSignInState();
    window.addEventListener('storage', syncSignInState);
    return () => window.removeEventListener('storage', syncSignInState);
  }, [location.pathname]);

  return (
    <nav className="navbar">
      <Link to="/" className="nav-logo">
        <div className="nav-logo-mark">Tv</div>
        <span>Tyrone validation</span>
      </Link>
      <Link to="/products" className="nav-link">Products</Link>
      {isSignedIn ? (
        <Link to="/ticketing" className="nav-link nav-login">Account</Link>
      ) : (
        <Link to="/login" className="nav-link nav-login">Sign in</Link>
      )}
    </nav>
  );
};

export default Navigation;
