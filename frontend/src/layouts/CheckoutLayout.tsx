import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Moon, ShieldCheck, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { Button } from '../components/shared/Button';

interface CheckoutLayoutProps {
  children: ReactNode;
  shopName?: string;
  isTestMode?: boolean;
}

export function CheckoutLayout({ children, shopName = 'PrintPulse', isTestMode }: CheckoutLayoutProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="user-layout kiosk-mobile-root">
      <header className="user-header checkout-header">
        <div className="checkout-header-brand">
          <h1 className="user-header-title checkout-header-title" title={shopName.toUpperCase()}>
            {shopName.toUpperCase()}
          </h1>
          <span className="user-header-sub checkout-header-sub">// UPI_TERMINAL</span>
        </div>

        <div className="checkout-header-controls">
          {typeof isTestMode === 'boolean' && (
            <span className={`badge ${isTestMode ? 'badge-busy' : 'badge-idle'} checkout-env-badge`}>
              <ShieldCheck size={12} />
              <span>{isTestMode ? 'SANDBOX' : 'LIVE'}</span>
            </span>
          )}

          <Button
            type="button"
            variant="ghost"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            style={{ width: '36px', height: '36px', padding: 0, minHeight: '36px' }}
          >
            {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
          </Button>
        </div>
      </header>

      <main className="user-main" style={{ alignItems: 'center' }}>
        {children}

        <footer className="user-footer checkout-footer">
          <nav className="checkout-legal-links" aria-label="Legal and support">
            <Link to="/legal/terms">Terms</Link>
            <Link to="/legal/refunds">Refund Policy</Link>
            <Link to="/legal/privacy">Privacy</Link>
            <Link to="/contact">Contact</Link>
          </nav>
        </footer>
      </main>
    </div>
  );
}
