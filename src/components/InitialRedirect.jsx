import React, { useRef } from 'react';
import { Navigate } from 'react-router-dom';

// Yalnızca uygulama ilk açıldığında bir kez admin olmayan kullanıcıyı Poliçeler'e yönlendirir.
// Sonradan Dashboard'a serbestçe girebilirler.
export default function InitialRedirect({ user, children }) {
  const decided = useRef(false);

  if (!decided.current) {
    decided.current = true;
    const alreadyRedirected = sessionStorage.getItem('initialRedirectDone');
    if (!alreadyRedirected && user && user.role !== 'admin') {
      sessionStorage.setItem('initialRedirectDone', '1');
      return <Navigate to="/policies" replace />;
    }
    sessionStorage.setItem('initialRedirectDone', '1');
  }

  return children;
}