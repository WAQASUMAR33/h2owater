'use client';

import { useEffect, useState, Suspense, useRef } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import StaffPathGuard from './staff-path-guard';
import { resolveClientBranchId, getActiveBranchMeta, sanitizeUserForRequest, persistSessionUser } from '@/lib/branch-client';
import {
  Box,
  CircularProgress,
  Typography,
  useTheme,
  useMediaQuery
} from '@mui/material';
import {
  Dashboard as DashboardIcon,
  AddShoppingCart as SaleIcon,
  Factory as FactoryIcon,
  CalendarToday as CalendarIcon,
  Menu as MenuIcon,
} from '@mui/icons-material';
import Header from './header';
import Sidebar from './sidebar';
import ClientOnly from './client-only';
import { SIDEBAR_WIDTH } from '@/lib/brand-theme';
import PaymentPromiseReminderFab from './PaymentPromiseReminderFab';
import ErpBreadcrumbs from '@/components/erp/ErpBreadcrumbs';

const COLLAPSED_WIDTH = SIDEBAR_WIDTH.collapsed;
const EXPANDED_WIDTH = SIDEBAR_WIDTH.expanded;
const SIDEBAR_COLLAPSED_KEY = 'pos_sidebar_collapsed';

export default function DashboardLayout({ children }) {
  const [user, setUser] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [expandedDropdowns, setExpandedDropdowns] = useState({});
  const [isClient, setIsClient] = useState(false);
  const [branchLabel, setBranchLabel] = useState('');
  const userRef = useRef(null);
  const didInitRef = useRef(false);

  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (didInitRef.current) return;
    didInitRef.current = true;

    setIsClient(true);

    const userData = localStorage.getItem('user');
    if (!userData) {
      window.location.href = '/';
      return;
    }

    try {
      const parsedUser = persistSessionUser(JSON.parse(userData));
      if (!parsedUser) {
        window.location.href = '/';
        return;
      }
      setUser(parsedUser);
      userRef.current = parsedUser;

      const meta = getActiveBranchMeta();
      if (meta.name) setBranchLabel(`${meta.name} (${meta.code})`);
      else if (parsedUser.branch?.branch_name) {
        setBranchLabel(parsedUser.branch.branch_name);
      } else if (parsedUser.branch_id) {
        setBranchLabel(`Branch #${parsedUser.branch_id}`);
      }

      if (!window.__branchFetchPatched) {
        const originalFetch = window.fetch.bind(window);
        window.__branchFetchPatched = true;
        window.__branchFetchOriginal = originalFetch;
        window.fetch = (input, init = {}) => {
          const url = typeof input === 'string' ? input : input?.url || '';
          if (url.startsWith('/api/')) {
            const baseHeaders = init.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined);
            const headers = new Headers(baseHeaders || {});
            const u = userRef.current;
            const safeUser = sanitizeUserForRequest(u);
            if (safeUser && !headers.has('x-user-json')) {
              headers.set('x-user-json', JSON.stringify(safeUser));
            }
            const branchId = resolveClientBranchId(u);
            if (branchId && !headers.has('x-branch-id')) {
              headers.set('x-branch-id', String(branchId));
            }
            return originalFetch(input, { ...init, headers });
          }
          return originalFetch(input, init);
        };
      }

      const onBranchChanged = () => {
        const m = getActiveBranchMeta();
        setBranchLabel(m.name ? `${m.name} (${m.code})` : '');
      };
      window.addEventListener('branch-changed', onBranchChanged);

      return () => {
        window.removeEventListener('branch-changed', onBranchChanged);
      };
    } catch (error) {
      window.location.href = '/';
    }
  }, [router]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (saved === 'true') setCollapsed(true);
    } catch {
      /* ignore storage errors */
    }
  }, []);

  useEffect(() => {
    const refreshUserFromStorage = () => {
      try {
        const raw = localStorage.getItem('user');
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed?.user_id) {
          setUser(parsed);
          userRef.current = parsed;
        }
      } catch {
        /* ignore parse errors */
      }
    };
    const onPermissionsUpdated = (e) => {
      if (e?.detail?.user_id) {
        setUser(e.detail);
        userRef.current = e.detail;
        return;
      }
      refreshUserFromStorage();
    };
    const onRoleMapUpdated = () => refreshUserFromStorage();
    window.addEventListener('user-permissions-updated', onPermissionsUpdated);
    window.addEventListener('role-permissions-updated', onRoleMapUpdated);
    window.addEventListener('storage', (e) => {
      if (e.key === 'user' || e.key === 'pos_custom_role_permissions') refreshUserFromStorage();
    });
    return () => {
      window.removeEventListener('user-permissions-updated', onPermissionsUpdated);
      window.removeEventListener('role-permissions-updated', onRoleMapUpdated);
    };
  }, []);

  const toggleSidebarCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        /* ignore storage errors */
      }
      return next;
    });
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    localStorage.removeItem('isAuthenticated');
    localStorage.removeItem('userRole');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('active_branch_id');
    localStorage.removeItem('active_branch_name');
    localStorage.removeItem('active_branch_code');
    localStorage.removeItem('login_mode');
    localStorage.removeItem('hq_pos_mode');
    window.location.href = '/';
  };

  const theme = useTheme();
  const isMobile = useMediaQuery(theme.breakpoints.down('lg'), { noSsr: true, defaultMatches: false });

  const sidebarWidth = (!isMobile && collapsed) ? COLLAPSED_WIDTH : EXPANDED_WIDTH;
  const sidebarTransition = theme.transitions.create(['width', 'margin'], {
    easing: theme.transitions.easing.easeInOut,
    duration: theme.transitions.duration.standard,
  });

  if (!isClient || !user) {
    return (
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'background.default' }}>
        <CircularProgress size={80} />
      </Box>
    );
  }

  return (
    <>
    {isClient && user && (
      <Suspense fallback={null}>
        <StaffPathGuard user={user} isClient={isClient} />
      </Suspense>
    )}
    <style>{`
      .munshi-ji-dock {
        right: max(12px, env(safe-area-inset-right, 0px));
        left: auto;
      }
      @media (max-width: 1199px) {
        .munshi-ji-dock { bottom: 72px !important; }
      }
      @media (min-width: 640px) {
        .munshi-ji-dock { right: 20px; }
      }
      @media (min-width: 900px) {
        .munshi-ji-dock { right: 24px; }
      }
      @media print {
        .no-print { display: none !important; }
        body { overflow: visible !important; background: white !important; }
        * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
      }
      body.report-fullscreen-open .dashboard-layout-root .MuiDrawer-root,
      body.report-fullscreen-open .dashboard-layout-root .MuiAppBar-root {
        visibility: hidden !important;
        pointer-events: none !important;
      }
    `}</style>
    <ClientOnly fallback={
      <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: 'background.default' }}>
        <CircularProgress size={80} />
      </Box>
    }>
      <Box
        className="dashboard-layout-root"
        sx={{
          display: 'flex',
          height: '100dvh',
          maxHeight: '100dvh',
          width: '100%',
          maxWidth: '100vw',
          overflow: 'hidden',
          bgcolor: 'background.default',
        }}
      >
        {/* Sidebar — hidden when printing */}
        <Box sx={{ '@media print': { display: 'none !important' } }}>
          <Suspense fallback={null}>
            <Sidebar
              sidebarOpen={sidebarOpen}
              setSidebarOpen={setSidebarOpen}
              collapsed={collapsed}
              onToggleCollapse={toggleSidebarCollapsed}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              expandedDropdowns={expandedDropdowns}
              setExpandedDropdowns={setExpandedDropdowns}
              user={user}
            />
          </Suspense>
        </Box>

        {/* Main Content */}
        <Box
          component="main"
          sx={{
            flexGrow: 1,
            minWidth: 0,
            minHeight: 0,
            width: { lg: `calc(100% - ${sidebarWidth}px)` },
            transition: sidebarTransition,
            bgcolor: 'background.default',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
            '@media print': { width: '100% !important', marginLeft: '0 !important', height: 'auto', maxHeight: 'none', overflow: 'visible' },
          }}
        >
          {/* Header — hidden when printing */}
          <Box sx={{ '@media print': { display: 'none !important' } }}>
            <Suspense fallback={null}>
              <Header
                sidebarOpen={sidebarOpen}
                setSidebarOpen={setSidebarOpen}
                collapsed={collapsed}
                onToggleCollapse={toggleSidebarCollapsed}
                activeTab={activeTab}
                user={user}
                branchLabel={branchLabel}
                onLogout={handleLogout}
              />
            </Suspense>
          </Box>

          {/* Breadcrumb navigation strip */}
          <Suspense fallback={null}>
            <ErpBreadcrumbs rootHref="/dashboard" rootLabel="ERP" />
          </Suspense>

          {/* Main Content Area */}
          <Box
            className="dashboard-main-scroll"
            sx={{
              flex: '1 1 0',
              height: 0,
              minHeight: 0,
              overflowY: 'auto',
              overflowX: 'hidden',
              WebkitOverflowScrolling: 'touch',
              bgcolor: '#F3F5F8',
              p: { xs: 1, sm: 1.5, md: 2 },
              pb: { xs: '74px', lg: 2 },
              '@media print': { padding: 0, overflow: 'visible', height: 'auto' },
            }}
          >
            {children}
          </Box>

          {/* Mobile Bottom Navigation Bar */}
          <Box
            className="no-print"
            component="nav"
            aria-label="Mobile quick navigation"
            sx={{
              display: { xs: 'flex', lg: 'none' },
              position: 'fixed',
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: 40,
              bgcolor: '#061830',
              borderTop: '1px solid rgba(56, 189, 248, 0.24)',
              boxShadow: '0 -4px 20px rgba(4, 18, 38, 0.22)',
              px: 0.75,
              pt: 0.6,
              pb: 'max(6px, env(safe-area-inset-bottom, 6px))',
              alignItems: 'center',
              justifyContent: 'space-around',
              gap: 0.5,
              '@media print': { display: 'none !important' },
            }}
          >
            {[
              { label: 'Home', path: '/dashboard', icon: DashboardIcon, match: (p) => p === '/dashboard' || p === '/dashboard/' },
              { label: 'Sales', path: '/dashboard/sales', icon: SaleIcon, match: (p) => p?.startsWith('/dashboard/sales') },
              { label: 'Production', path: '/dashboard/production', icon: FactoryIcon, match: (p) => p?.startsWith('/dashboard/production') },
              { label: 'Day End', path: '/dashboard/day-end', icon: CalendarIcon, match: (p) => p?.startsWith('/dashboard/day-end') },
            ].map((item) => {
              const active = item.match(pathname);
              const Icon = item.icon;
              return (
                <Box
                  key={item.path}
                  component="button"
                  type="button"
                  onClick={() => router.push(item.path)}
                  sx={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 0.25,
                    py: 0.55,
                    px: 0.5,
                    border: active ? '1px solid rgba(56, 189, 248, 0.4)' : '1px solid transparent',
                    borderRadius: '10px',
                    background: active ? 'linear-gradient(135deg, rgba(14,165,233,0.28) 0%, rgba(56,189,248,0.12) 100%)' : 'transparent',
                    color: active ? '#38BDF8' : '#94A3B8',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <Icon sx={{ fontSize: 19 }} />
                  <Typography sx={{ fontSize: '0.64rem', fontWeight: active ? 700 : 500, color: active ? '#FFFFFF' : '#94A3B8', lineHeight: 1.1 }}>
                    {item.label}
                  </Typography>
                </Box>
              );
            })}
            <Box
              component="button"
              type="button"
              onClick={() => setSidebarOpen(true)}
              sx={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 0.25,
                py: 0.55,
                px: 0.5,
                border: '1px solid transparent',
                borderRadius: '10px',
                background: 'transparent',
                color: '#94A3B8',
                cursor: 'pointer',
              }}
            >
              <MenuIcon sx={{ fontSize: 19 }} />
              <Typography sx={{ fontSize: '0.64rem', fontWeight: 500, color: '#94A3B8', lineHeight: 1.1 }}>
                Menu
              </Typography>
            </Box>
          </Box>
        </Box>
        <PaymentPromiseReminderFab user={user} />
      </Box>
    </ClientOnly>
    </>
  );
}
