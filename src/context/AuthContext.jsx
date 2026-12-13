import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { apiRequest, getStoredToken, setApiToken, setSavedLoginEmail } from '../lib/api.js';
import { useToast } from '../components/ToastProvider.jsx';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const { showToast } = useToast();

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return () => { active = false; };
    }

    apiRequest('auth/me')
      .then(({ user: restoredUser }) => {
        if (active) setUser(restoredUser);
      })
      .catch(error => {
        if (!active) return;
        if (error.status === 401) {
          setApiToken(null);
          setUser(null);
        } else {
          showToast(error.message, 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [showToast]);

  useEffect(() => {
    const expire = () => {
      setApiToken(null);
      setUser(null);
      showToast('Your session has expired. Please sign in again.', 'error');
    };
    window.addEventListener('rigifix:session-expired', expire);
    return () => window.removeEventListener('rigifix:session-expired', expire);
  }, [showToast]);

  const signIn = useCallback((token, nextUser, email) => {
    setApiToken(token);
    setSavedLoginEmail(email);
    setUser(nextUser);
  }, []);

  const signOut = useCallback(async () => {
    try {
      if (getStoredToken()) await apiRequest('auth/logout', { method: 'POST' });
    } catch {
      // Local sign-out must still complete if the API is unavailable.
    } finally {
      setApiToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, loading, signIn, signOut }), [user, loading, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
