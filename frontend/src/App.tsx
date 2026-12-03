import React, { useCallback, useEffect, useState } from 'react';
import { api, setApiUserId } from './api';
import { GraphicsView } from './components/GraphicsView';
import { HeaderBar } from './components/HeaderBar';
import { LoginScreen } from './components/LoginScreen';
import { ManagerView } from './components/ManagerView';
import { PhotographerView } from './components/PhotographerView';
import { WebmasterView } from './components/WebmasterView';
import { DEMO_ACCOUNTS, type Notification, type Product, type Role, type User } from './types';

const STORAGE_KEY = 'omo_fashion_user';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error';
}

function readStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    if (parsed && parsed.id && parsed.role) {
      setApiUserId(parsed.id);
      return parsed;
    }
  } catch {
    // ignore malformed localStorage
  }
  return null;
}

export const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(() => readStoredUser());
  const [products, setProducts] = useState<Product[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshData = useCallback(async () => {
    if (!user) return;
    setDataLoading(true);
    try {
      const [prods, notifs] = await Promise.all([api.getProducts(), api.getNotifications()]);
      setProducts(prods);
      setNotifications(notifs);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Chyba při načítání dat ze serveru', 'error');
    } finally {
      setDataLoading(false);
    }
  }, [user, notify]);

  useEffect(() => {
    if (!user) return;
    setApiUserId(user.id);
    void refreshData();
  }, [user, refreshData]);

  const handleLogin = async (email: string, password: string) => {
    setLoginLoading(true);
    setLoginError(null);
    try {
      const loggedUser = await api.login(email, password);
      setApiUserId(loggedUser.id);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(loggedUser));
      setUser(loggedUser);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Přihlášení se nezdařilo.');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSwitchRole = async (role: Role) => {
    const targetAccount = DEMO_ACCOUNTS.find((a) => a.role === role);
    if (!targetAccount) return;
    setSwitchingRole(true);
    try {
      const nextUser = await api.login(targetAccount.email, targetAccount.password);
      setApiUserId(nextUser.id);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextUser));
      setUser(nextUser);
      notify(`Přepnuto na roli: ${nextUser.role}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Přepnutí role selhalo', 'error');
    } finally {
      setSwitchingRole(false);
    }
  };

  const handleLogout = () => {
    setApiUserId(null);
    localStorage.removeItem(STORAGE_KEY);
    setUser(null);
    setProducts([]);
    setNotifications([]);
  };

  const handleMarkRead = async (id: string) => {
    try {
      await api.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Chyba při označení upozornění', 'error');
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllNotificationsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Chyba při označení upozornění', 'error');
    }
  };

  const handleResetDemo = async () => {
    if (!window.confirm('Obnovit demo data do výchozího stavu?')) return;
    setResettingDemo(true);
    try {
      await api.resetDemo();
      const roleAccount = DEMO_ACCOUNTS.find((a) => a.role === user?.role) ?? DEMO_ACCOUNTS[0];
      const freshUser = await api.login(roleAccount.email, roleAccount.password);
      setApiUserId(freshUser.id);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(freshUser));
      setUser(freshUser);
      notify('Demo data byla úspěšně obnovena.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset demo dat selhal', 'error');
    } finally {
      setResettingDemo(false);
    }
  };

  if (!user) {
    return <LoginScreen onLogin={handleLogin} loading={loginLoading} error={loginError} />;
  }

  return (
    <div className="app-layout">
      <HeaderBar
        user={user}
        notifications={notifications}
        switchingRole={switchingRole}
        resettingDemo={resettingDemo}
        onSwitchRole={handleSwitchRole}
        onMarkRead={handleMarkRead}
        onMarkAllRead={handleMarkAllRead}
        onResetDemo={handleResetDemo}
        onLogout={handleLogout}
      />

      {toast && (
        <div
          className={`toast-banner ${toast.type === 'error' ? 'toast-error' : 'toast-success'}`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
          <button
            type="button"
            className="toast-close"
            aria-label="Zavřít oznámení"
            onClick={() => setToast(null)}
          >
            ×
          </button>
        </div>
      )}

      <main className="main-container">
        {dataLoading && products.length === 0 ? (
          <div className="empty-state">
            <h3>Načítám workflow data…</h3>
          </div>
        ) : (
          <>
            {user.role === 'Manager' && (
              <ManagerView
                currentUser={user}
                products={products}
                onRefresh={refreshData}
                onNotify={notify}
              />
            )}
            {user.role === 'Photographer' && (
              <PhotographerView products={products} onRefresh={refreshData} onNotify={notify} />
            )}
            {user.role === 'Graphics team' && (
              <GraphicsView products={products} onRefresh={refreshData} onNotify={notify} />
            )}
            {user.role === 'Webmaster' && (
              <WebmasterView products={products} onRefresh={refreshData} onNotify={notify} />
            )}
          </>
        )}
      </main>
    </div>
  );
};

export default App;
