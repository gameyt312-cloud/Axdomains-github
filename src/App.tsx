import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  Activity,
  Cloud,
  Globe,
  Layers,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Scale,
  Search,
  Server,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Tv,
  X,
} from 'lucide-react';
import {
  auth,
  signInWithGoogle,
  signOutUser,
  testFirestoreConnection,
} from './firebase';
import {
  clearCloudCart,
  completeCheckoutOrder,
  deleteCartItemFromFirestore,
  ensureFirestoreUserProfile,
  fetchCloudCart,
  fetchInfrastructureStatus,
  fetchUserDomains,
  fetchUserDomainsFromFirestore,
  fetchUserOrders,
  fetchUserOrdersFromFirestore,
  fetchWallet,
  removeCloudCartItem,
  subscribeCloudCartFromFirestore,
  syncCartItemToFirestore,
  syncDomainToFirestore,
  syncOrderToFirestore,
  upsertCloudCartItem,
} from './services/api';
import type {
  CartItem,
  DomainOrderItem,
  DomainRegistrationItem,
  InfrastructureStatusResponse,
  WalletResponse,
} from './types/axdomains';
import { ADS_REQUIRED_FOR_SUBDOMAIN } from './utils/domainValidation';
import { DomainSearchSection } from './components/DomainSearchSection';
import { TldCatalogView } from './components/TldCatalogView';
import { DomainsPortfolioView } from './components/DomainsPortfolioView';
import { CreditsWalletView } from './components/CreditsWalletView';
import { DnsSslConsoleView } from './components/DnsSslConsoleView';
import { HostingSetupView } from './components/HostingSetupView';
import { InfrastructureReadinessView } from './components/InfrastructureReadinessView';
import { LegalAndAbuseView } from './components/LegalAndAbuseView';
import { AdminOrdersView } from './components/AdminOrdersView';
import { RegistrationDrawer } from './components/RegistrationDrawer';
import { CheckoutDrawer } from './components/CheckoutDrawer';

type WorkspaceTab =
  | 'search'
  | 'catalog'
  | 'credits'
  | 'domains'
  | 'dns'
  | 'hosting'
  | 'infrastructure'
  | 'legal'
  | 'admin';

const BASE_NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof Search }> = [
  { id: 'search', label: 'Domain Search', icon: Search },
  { id: 'catalog', label: '100+ Extensions', icon: LayoutGrid },
  { id: 'credits', label: 'Watch Ads', icon: Tv },
  { id: 'domains', label: 'My Domains & Orders', icon: Layers },
  { id: 'dns', label: 'Cloudflare DNS & SSL', icon: Activity },
  { id: 'hosting', label: 'AI Website Builder', icon: Sparkles },
  { id: 'infrastructure', label: 'Provider Status', icon: Server },
  { id: 'legal', label: 'Legal & Abuse', icon: Scale },
];

const ADMIN_EMAIL = 'strikezonebd@gmail.com';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('search');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<WalletResponse | null>(null);
  const [domains, setDomains] = useState<DomainRegistrationItem[]>([]);
  const [orders, setOrders] = useState<DomainOrderItem[]>([]);
  const [infra, setInfra] = useState<InfrastructureStatusResponse | null>(null);
  const [infraLoading, setInfraLoading] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  const [inspectTargetDomain, setInspectTargetDomain] = useState('cloudflare.com');
  const [hostingTargetDomainId, setHostingTargetDomainId] = useState<string | undefined>(undefined);
  const [subdomainModalFqdn, setSubdomainModalFqdn] = useState<string | null>(null);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  async function loadInfra() {
    setInfraLoading(true);
    try {
      const data = await fetchInfrastructureStatus();
      setInfra(data);
    } catch {
      // Leave null if server unreachable
    } finally {
      setInfraLoading(false);
    }
  }

  async function loadUserData(currentUser: User) {
    try {
      const [walletData, domainsData, fsDomains, ordersData, fsOrders, cartData] =
        await Promise.all([
          fetchWallet(),
          fetchUserDomains(),
          fetchUserDomainsFromFirestore(currentUser.uid),
          fetchUserOrders(),
          fetchUserOrdersFromFirestore(currentUser.uid),
          fetchCloudCart(),
        ]);
      setWallet(walletData);

      // Hydrate and merge SQLite + Cloud Firestore records so Cloud Run restarts never lose user history
      const domainMap = new Map<string, DomainRegistrationItem>();
      for (const d of fsDomains) domainMap.set(d.id, d);
      for (const d of domainsData.domains) {
        domainMap.set(d.id, d);
        if (!fsDomains.some((fd) => fd.id === d.id)) {
          void syncDomainToFirestore(d);
        }
      }
      setDomains(
        Array.from(domainMap.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      );

      const orderMap = new Map<string, DomainOrderItem>();
      for (const o of fsOrders) orderMap.set(o.id, o);
      for (const o of ordersData.orders) {
        orderMap.set(o.id, o);
        if (!fsOrders.some((fo) => fo.id === o.id)) {
          void syncOrderToFirestore(o);
        }
      }
      setOrders(
        Array.from(orderMap.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );

      setCart((memoryCart) => {
        const merged = new Map<string, CartItem>();
        for (const item of cartData.items) merged.set(item.fqdn, item);
        for (const item of memoryCart) {
          if (!merged.has(item.fqdn)) {
            merged.set(item.fqdn, item);
            void upsertCloudCartItem(item);
            void syncCartItemToFirestore(item);
          }
        }
        return Array.from(merged.values());
      });

      await ensureFirestoreUserProfile(currentUser, walletData.credits, walletData.adsWatched);

      // Handle Stripe Checkout redirect return if present
      const params = new URLSearchParams(window.location.search);
      const sessionId = params.get('checkout_session_id');
      const orderId = params.get('order_id');
      const orderType = params.get('order_type');
      const canceled = params.get('checkout_canceled') || params.get('cancel');

      if (canceled) {
        window.history.replaceState({}, document.title, window.location.pathname);
        setCheckoutBanner({
          type: 'error',
          message: 'Stripe checkout was canceled before payment settled.',
        });
      } else if (sessionId && orderId) {
        window.history.replaceState({}, document.title, window.location.pathname);
        try {
          const completed = await completeCheckoutOrder({ orderId, sessionId });
          await syncOrderToFirestore(completed.order);
          if (completed.domain) {
            await syncDomainToFirestore(completed.domain);
          }
          setOrders((prev) => [completed.order, ...prev.filter((o) => o.id !== completed.order.id)]);
          if (completed.domain) {
            setDomains((prev) => [
              completed.domain!,
              ...prev.filter((d) => d.id !== completed.domain!.id),
            ]);
          }
          setActiveTab('domains');
          setCheckoutBanner({
            type: 'success',
            message:
              orderType === 'renew'
                ? `Renewal verified for ${completed.domain?.fqdn ?? completed.order.fqdn}. Updated expiry: ${completed.domain?.expiresAt?.slice(0, 10) ?? 'synced'}.`
                : `Payment verified for ${completed.domain?.fqdn ?? completed.order.fqdn}. Provisioning status: ${completed.domain?.status ?? completed.order.provisioningStatus}.`,
          });
        } catch (err) {
          setCheckoutBanner({
            type: 'error',
            message:
              err instanceof Error ? err.message : 'Unable to finalize Stripe checkout order.',
          });
        }
      }
    } catch {
      // Handled gracefully
    }
  }

  useEffect(() => {
    void testFirestoreConnection();
    void loadInfra();

    let unsubCloudCart: (() => void) | null = null;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      if (unsubCloudCart) {
        unsubCloudCart();
        unsubCloudCart = null;
      }
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void loadUserData(nextUser);
        unsubCloudCart = subscribeCloudCartFromFirestore(nextUser.uid, (cloudItems) => {
          if (cloudItems.length > 0) {
            setCart(cloudItems);
          }
        });
      } else {
        setWallet(null);
        setDomains([]);
        setOrders([]);
      }
    });
    return () => {
      unsub();
      if (unsubCloudCart) unsubCloudCart();
    };
  }, []);

  async function handleSignIn() {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.');
    }
  }

  async function handleSignOut() {
    setCart([]);
    await signOutUser();
  }

  function handleAddToCart(item: CartItem) {
    setCart((prev) => {
      if (prev.some((existing) => existing.fqdn === item.fqdn)) return prev;
      return [...prev, item];
    });
    if (user) {
      void upsertCloudCartItem(item);
      void syncCartItemToFirestore(item);
    }
    setCartOpen(true);
  }

  function handleUpdateCartItem(fqdn: string, patch: Partial<CartItem>) {
    setCart((prev) =>
      prev.map((c) => {
        if (c.fqdn !== fqdn) return c;
        const next = { ...c, ...patch };
        if (user) {
          void upsertCloudCartItem(next);
          void syncCartItemToFirestore(next);
        }
        return next;
      }),
    );
  }

  function handleRemoveCartItem(fqdn: string) {
    setCart((prev) => prev.filter((c) => c.fqdn !== fqdn));
    if (user) {
      void removeCloudCartItem(fqdn);
      void deleteCartItemFromFirestore(fqdn);
    }
  }

  function handleClearCart() {
    const existing = [...cart];
    setCart([]);
    if (user) {
      void clearCloudCart();
      for (const item of existing) {
        void deleteCartItemFromFirestore(item.fqdn);
      }
    }
  }

  const isAdmin = user?.email?.toLowerCase() === ADMIN_EMAIL;
  const navItems = isAdmin
    ? [...BASE_NAV_ITEMS, { id: 'admin' as const, label: 'Admin Ops', icon: ShieldAlert }]
    : BASE_NAV_ITEMS;
  const activeNavMeta = navItems.find((n) => n.id === activeTab) ?? navItems[0];
  const adsWatched = wallet?.adsWatched ?? 0;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F4F5F7] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop hPanel Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-16 px-6 border-b border-slate-200 flex items-center gap-2.5">
          <Globe className="w-5 h-5 text-[#5025D1] shrink-0" aria-hidden="true" />
          <span className="text-base font-bold tracking-tight font-display text-slate-900 whitespace-nowrap">
            AXDOMAINS
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Workspace navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center justify-between gap-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#5025D1] text-white'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'domains' && (domains.length > 0 || orders.length > 0) && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    {domains.length}
                  </span>
                )}
                {item.id === 'credits' && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-indigo-100' : 'text-slate-500'
                    }`}
                  >
                    {adsWatched}/{ADS_REQUIRED_FOR_SUBDOMAIN}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1.5">
          <div className="font-semibold text-slate-800 inline-flex items-center gap-1.5">
            <Cloud className="w-3.5 h-3.5 text-[#00B090]" aria-hidden="true" />
            <span>100% Cloud Specs</span>
          </div>
          <div className="text-[11px] text-slate-500">
            Zero local phone/PC storage
          </div>
          <div className="pt-1 border-t border-slate-100 space-y-0.5 font-mono tabular-nums text-[11px]">
            <div>Cloudflare: {infra?.cloudflare.tokenVerified ? 'Verified' : 'Setup Needed'}</div>
            <div>Hostinger: {infra?.hostinger.configured ? 'Connected' : 'Setup Needed'}</div>
            <div>Registrar: {infra?.registrar.configured ? infra.registrar.provider : 'Setup Needed'}</div>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract (3 zones max: left brand/breadcrumb, right cart + credits + account) */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-2 text-slate-600 hover:text-slate-900 rounded-lg hover:bg-slate-100"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="lg:hidden font-bold font-display text-slate-900 whitespace-nowrap">
                AXDOMAINS
              </span>
              <span className="hidden lg:inline text-slate-400">hPanel</span>
              <span className="hidden lg:inline text-slate-300" aria-hidden="true">
                /
              </span>
              <span className="hidden lg:inline font-semibold text-slate-900 truncate">
                {activeNavMeta.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label="Open domain cart"
              className="px-3 py-1.5 text-xs font-semibold text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ShoppingCart className="w-3.5 h-3.5 text-[#5025D1]" aria-hidden="true" />
              <span className="font-mono tabular-nums">Cart ({cart.length})</span>
            </button>

            {authReady && user ? (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab('credits')}
                  className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-slate-700 hover:text-[#5025D1] tabular-nums whitespace-nowrap"
                >
                  <span>
                    {(wallet?.credits ?? 0).toLocaleString()} cr ({adsWatched}/100 ads)
                  </span>
                </button>
                <span className="hidden xl:inline text-xs text-slate-500 truncate max-w-[160px]">
                  {user.email}
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#5025D1] rounded-lg hover:bg-[#431EB5] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </header>

        {/* Mobile Navigation Panel */}
        {mobileMenuOpen && (
          <nav
            className="lg:hidden bg-white border-b border-slate-200 px-4 py-3 grid grid-cols-2 gap-2"
            aria-label="Mobile workspace navigation"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`px-3 py-2.5 rounded-lg text-xs font-medium flex items-center gap-2 whitespace-nowrap ${
                    active ? 'bg-[#5025D1] text-white' : 'bg-slate-50 text-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Main Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {authError && (
            <div
              role="alert"
              className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
            >
              {authError}
            </div>
          )}

          {checkoutBanner && (
            <div
              role="status"
              className={`p-3.5 rounded-lg text-xs border flex items-center justify-between gap-3 ${
                checkoutBanner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              <span>{checkoutBanner.message}</span>
              <button
                type="button"
                onClick={() => setCheckoutBanner(null)}
                className="font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16 }}
            >
              {activeTab === 'search' && (
                <DomainSearchSection
                  credits={wallet?.credits ?? 0}
                  adsWatched={adsWatched}
                  isAuthenticated={Boolean(user)}
                  infra={infra}
                  cart={cart}
                  onAddToCart={handleAddToCart}
                  onOpenCart={() => setCartOpen(true)}
                  onStartSubdomainRegistration={(fqdn) => setSubdomainModalFqdn(fqdn)}
                  onInspectDns={(fqdn) => {
                    setInspectTargetDomain(fqdn);
                    setActiveTab('dns');
                  }}
                  onOpenCatalog={() => setActiveTab('catalog')}
                  onOpenAds={() => setActiveTab('credits')}
                  onOpenHosting={() => setActiveTab('hosting')}
                  onOpenInfrastructure={() => setActiveTab('infrastructure')}
                />
              )}

              {activeTab === 'catalog' && (
                <TldCatalogView
                  cart={cart}
                  onAddToCart={handleAddToCart}
                  onRedeemSubdomain={(fqdn) => setSubdomainModalFqdn(fqdn)}
                  onOpenCart={() => setCartOpen(true)}
                />
              )}

              {activeTab === 'credits' && (
                <CreditsWalletView
                  wallet={wallet}
                  isAuthenticated={Boolean(user)}
                  onSignIn={() => void handleSignIn()}
                  onWalletUpdated={(next) => setWallet(next)}
                  onRedeemClick={() => setActiveTab('search')}
                />
              )}

              {activeTab === 'domains' && (
                <DomainsPortfolioView
                  domains={domains}
                  orders={orders}
                  isAuthenticated={Boolean(user)}
                  onSignIn={() => void handleSignIn()}
                  onDomainUpdated={(updated) => {
                    setDomains((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
                  }}
                  onOrderRecorded={(order) => {
                    setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
                  }}
                  onManageDns={(domain) => {
                    setInspectTargetDomain(domain.fqdn);
                    setActiveTab('dns');
                  }}
                  onConfigureHosting={(domain) => {
                    setHostingTargetDomainId(domain.id);
                    setActiveTab('hosting');
                  }}
                  onGoToSearch={() => setActiveTab('search')}
                />
              )}

              {activeTab === 'dns' && (
                <DnsSslConsoleView
                  initialDomain={inspectTargetDomain}
                  domains={domains}
                  isAuthenticated={Boolean(user)}
                  onSignIn={() => void handleSignIn()}
                />
              )}

              {activeTab === 'hosting' && (
                <HostingSetupView
                  initialDomainId={hostingTargetDomainId}
                  domains={domains}
                  isAuthenticated={Boolean(user)}
                  userUid={user?.uid}
                  onSignIn={() => void handleSignIn()}
                />
              )}

              {activeTab === 'infrastructure' && (
                <InfrastructureReadinessView
                  infra={infra}
                  loading={infraLoading}
                  onRefresh={() => void loadInfra()}
                />
              )}

              {activeTab === 'legal' && <LegalAndAbuseView />}

              {activeTab === 'admin' && isAdmin && <AdminOrdersView />}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="border-t border-slate-200 bg-white px-4 sm:px-6 py-3 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>AXDOMAINS · Real Hostinger, Porkbun &amp; Cloudflare Edge Infrastructure</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setActiveTab('legal')}
              className="hover:text-[#5025D1] underline"
            >
              Terms, Privacy, Refunds &amp; Report Abuse
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('infrastructure')}
              className="hover:text-[#5025D1] underline"
            >
              Provider Health
            </button>
          </div>
        </footer>
      </div>

      {subdomainModalFqdn && (
        <RegistrationDrawer
          fqdn={subdomainModalFqdn}
          credits={wallet?.credits ?? 0}
          adsWatched={adsWatched}
          isAuthenticated={Boolean(user)}
          onSignIn={() => void handleSignIn()}
          onOpenAds={() => setActiveTab('credits')}
          onClose={() => setSubdomainModalFqdn(null)}
          onCompleted={(domain, newCredits) => {
            setDomains((prev) => [domain, ...prev.filter((d) => d.id !== domain.id)]);
            if (typeof newCredits === 'number' && wallet) {
              setWallet({ ...wallet, credits: newCredits });
            }
          }}
        />
      )}

      <CheckoutDrawer
        open={cartOpen}
        cart={cart}
        isAuthenticated={Boolean(user)}
        userName={user?.displayName ?? ''}
        userEmail={user?.email ?? ''}
        onSignIn={() => void handleSignIn()}
        onClose={() => setCartOpen(false)}
        onUpdateItem={handleUpdateCartItem}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={handleClearCart}
        onOrderRecorded={(order, domain) => {
          setOrders((prev) => [order, ...prev.filter((o) => o.id !== order.id)]);
          if (domain) {
            setDomains((prev) => [domain, ...prev.filter((d) => d.id !== domain.id)]);
          }
        }}
        onOpenInfrastructure={() => setActiveTab('infrastructure')}
        onOpenPortfolio={() => setActiveTab('domains')}
        onOpenLegal={() => setActiveTab('legal')}
      />
      </div>
    </MotionConfig>
  );
}
