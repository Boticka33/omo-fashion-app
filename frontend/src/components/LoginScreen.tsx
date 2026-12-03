import React, { useState } from 'react';
import { DEMO_ACCOUNTS, type DemoAccount } from '../types';

interface LoginScreenProps {
  onLogin: (email: string, password: string) => Promise<void>;
  loading: boolean;
  error: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin, loading, error }) => {
  const [email, setEmail] = useState('manager@fashion.cz');
  const [password, setPassword] = useState('1234');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onLogin(email.trim(), password);
  };

  const handleDemoLogin = async (account: DemoAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    await onLogin(account.email, account.password);
  };

  return (
    <div className="login-page">
      <div className="login-shell">
        <div className="login-hero">
          <div className="brand-pill">OMO Fashion • TO-BE Workflow</div>
          <h1>Správa uvedení nového produktu na e-shop</h1>
          <p className="login-subtitle">
            Interní aplikace pro koordinaci rolí Manager, Photographer, Graphics team a Webmaster
            od prvního testu vzorku až po publikaci na Shopify.
          </p>
          <div className="workflow-summary-box">
            <div className="workflow-summary-title">Automatizovaný tok podkladů</div>
            <ul>
              <li>1. Testování produktu (Manager)</li>
              <li>2. Paralelní příprava fotek a grafiky na Google Drive</li>
              <li>3. Synchronizace bez stahování a tvorba listingu (Webmaster)</li>
              <li>4. Review s 24h SLA upomínkou a publikace na Shopify</li>
            </ul>
          </div>
        </div>

        <div className="login-card">
          <h2>Přihlášení do systému</h2>
          <p className="muted-text">Zadejte přihlašovací údaje nebo využijte 1-click demo roli.</p>

          {error && (
            <div className="alert-box alert-danger" role="alert">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="stack-form">
            <div className="form-group">
              <label htmlFor="login-email">E-mail</label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="manager@fashion.cz"
              />
            </div>

            <div className="form-group">
              <label htmlFor="login-password">Heslo</label>
              <input
                id="login-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••"
              />
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={loading}>
              {loading ? 'Přihlašuji…' : 'Přihlásit se'}
            </button>
          </form>

          <div className="divider-label">
            <span>Okamžité demo přihlášení podle role</span>
          </div>

          <div className="demo-role-grid">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.role}
                type="button"
                className="demo-role-btn"
                disabled={loading}
                onClick={() => handleDemoLogin(acc)}
              >
                <span className="demo-role-name">{acc.label}</span>
                <span className="demo-role-email">{acc.email}</span>
                <span className="demo-role-desc">{acc.description}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
