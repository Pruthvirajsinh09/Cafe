import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
  setStoredSession
} from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(Boolean(getStoredToken()));

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    apiRequest('/auth/me')
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => {
        clearStoredSession();
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  async function loginWithCredentials(username, password) {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      public: true,
      body: { username, password }
    });
    setStoredSession(res.token, res.user);
    setUser(res.user);
    return res.user;
  }

  async function loginWithPin(role, pin) {
    const res = await apiRequest('/auth/login', {
      method: 'POST',
      public: true,
      body: { role, pin }
    });
    setStoredSession(res.token, res.user);
    setUser(res.user);
    return res.user;
  }

  function logout() {
    clearStoredSession();
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, loginWithCredentials, loginWithPin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
