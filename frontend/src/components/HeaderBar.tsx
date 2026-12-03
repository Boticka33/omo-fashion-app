import React, { useEffect, useRef, useState } from 'react';
import { DEMO_ACCOUNTS, type Notification, type Role, type User } from '../types';
import { formatDateTime } from '../utils';

interface HeaderBarProps {
  user: User;
  notifications: Notification[];
  switchingRole: boolean;
  resettingDemo: boolean;
  onSwitchRole: (role: Role) => Promise<void>;
  onMarkRead: (id: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onResetDemo: () => Promise<void>;
  onLogout: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  user,
  notifications,
  switchingRole,
  resettingDemo,
  onSwitchRole,
  onMarkRead,
  onMarkAllRead,
  onResetDemo,
  onLogout,
}) => {
  const [notifOpen, setNotifOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  return (
    <header className="header-bar">
      <div className="header-inner">
        <div className="header-brand">
          <div className="brand-logo" aria-hidden="true">
            OF
          </div>
          <div>
            <div className="brand-title">OMO Fashion</div>
            <div className="brand-subtitle">
              Přihlášen: <strong>{user.name}</strong> ({user.role})
            </div>
          </div>
        </div>

        <div className="role-switcher" role="group" aria-label="Rychlé přepnutí role">
          <span className="role-switcher-label">Přepnout roli:</span>
          {DEMO_ACCOUNTS.map((acc) => {
            const active = user.role === acc.role;
            return (
              <button
                key={acc.role}
                type="button"
                disabled={switchingRole || active}
                className={`role-pill ${active ? 'is-active' : ''}`}
                onClick={() => onSwitchRole(acc.role)}
                title={`Přepnout na ${acc.role} (${acc.email})`}
              >
                {acc.label}
              </button>
            );
          })}
        </div>

        <div className="header-actions">
          <div className="notif-wrapper" ref={dropdownRef}>
            <button
              type="button"
              className="btn btn-icon notif-btn"
              onClick={() => setNotifOpen((prev) => !prev)}
              aria-expanded={notifOpen}
              aria-label={`Upozornění (${unreadCount} nepřečtených)`}
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
            </button>

            {notifOpen && (
              <div className="notif-dropdown" role="region" aria-label="Panel upozornění">
                <div className="notif-dropdown-header">
                  <div>
                    <strong>Upozornění & E-maily</strong>
                    <span className="notif-count-sub"> ({unreadCount} nepřečtených)</span>
                  </div>
                  {unreadCount > 0 && (
                    <button type="button" className="btn-link" onClick={onMarkAllRead}>
                      Označit vše jako přečtené
                    </button>
                  )}
                </div>

                {notifications.length === 0 ? (
                  <div className="notif-empty">Zatím žádná upozornění pro vaši roli.</div>
                ) : (
                  <ul className="notif-list">
                    {notifications.map((n) => (
                      <li key={n.id} className={`notif-item ${n.read ? 'is-read' : 'is-unread'}`}>
                        <div className="notif-item-top">
                          <span className="notif-title">{n.title}</span>
                          {n.email_simulated && (
                            <span className="email-sim-badge" title="Odesláno simulovaným e-mailem">
                              Simulovaný e-mail
                            </span>
                          )}
                        </div>
                        <p className="notif-message">{n.message}</p>
                        <div className="notif-item-footer">
                          <span className="notif-time">{formatDateTime(n.created_at)}</span>
                          {!n.read && (
                            <button
                              type="button"
                              className="btn-link"
                              onClick={() => onMarkRead(n.id)}
                            >
                              Označit jako přečtené
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={resettingDemo}
            onClick={onResetDemo}
            title="Obnoví ukázková data procesu"
          >
            {resettingDemo ? 'Resetuji…' : 'Resetovat demo'}
          </button>

          <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
            Odhlásit
          </button>
        </div>
      </div>
    </header>
  );
};
