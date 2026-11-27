import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CreditCard,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import {
  createCheckoutSession,
  fetchLiveDomainPricing,
  syncDomainToFirestore,
  syncOrderToFirestore,
} from '../services/api';
import type {
  CartItem,
  CheckoutSessionResult,
  DomainOrderItem,
  DomainRegistrationItem,
  PurchasableRegistrar,
  RegistrantContactInput,
} from '../types/axdomains';
import { calculateDomainOrderTotal, validateRegistrantContact } from '../utils/domainValidation';

interface CheckoutDrawerProps {
  open: boolean;
  cart: CartItem[];
  isAuthenticated: boolean;
  userName: string;
  userEmail: string;
  onSignIn: () => void;
  onClose: () => void;
  onUpdateItem: (fqdn: string, patch: Partial<CartItem>) => void;
  onRemoveItem: (fqdn: string) => void;
  onClearCart: () => void;
  onOrderRecorded: (order: DomainOrderItem, domain?: DomainRegistrationItem) => void;
  onOpenInfrastructure: () => void;
  onOpenPortfolio: () => void;
  onOpenLegal: () => void;
}

export function CheckoutDrawer({
  open,
  cart,
  isAuthenticated,
  userName,
  userEmail,
  onSignIn,
  onClose,
  onUpdateItem,
  onRemoveItem,
  onClearCart,
  onOrderRecorded,
  onOpenInfrastructure,
  onOpenPortfolio,
  onOpenLegal,
}: CheckoutDrawerProps) {
  const nameParts = (userName || '').trim().split(/\s+/);
  const [firstName, setFirstName] = useState(nameParts[0] || '');
  const [lastName, setLastName] = useState(nameParts.slice(1).join(' ') || '');
  const [email, setEmail] = useState(userEmail || '');
  const [phone, setPhone] = useState('');
  const [organization, setOrganization] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [stateRegion, setStateRegion] = useState('');
  const [postalCode, setPostalCode] = useState('');
  const [country, setCountry] = useState('US');
  const [hostingTarget, setHostingTarget] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [pricingLoadingFqdn, setPricingLoadingFqdn] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkoutOutcomes, setCheckoutOutcomes] = useState<CheckoutSessionResult[]>([]);

  useEffect(() => {
    if (userName) {
      const parts = userName.trim().split(/\s+/);
      if (!firstName && parts[0]) setFirstName(parts[0]);
      if (!lastName && parts.length > 1) setLastName(parts.slice(1).join(' '));
    }
    if (!email && userEmail) setEmail(userEmail);
  }, [userName, userEmail, firstName, lastName, email]);

  const totalUsd = cart.reduce(
    (sum, item) =>
      sum +
      calculateDomainOrderTotal({
        registerUsd: item.registerUsd,
        renewUsd: item.renewUsd,
        years: item.years,
        whoisPrivacy: true,
      }),
    0,
  );

  async function refreshLiveQuote(item: CartItem, nextProvider: PurchasableRegistrar, nextYears: number) {
    setPricingLoadingFqdn(item.fqdn);
    try {
      const quote = await fetchLiveDomainPricing(item.fqdn, nextProvider, nextYears);
      onUpdateItem(item.fqdn, {
        provider: nextProvider,
        years: nextYears,
        registerUsd: quote.registerUsd,
        renewUsd: quote.renewUsd,
      });
    } catch {
      onUpdateItem(item.fqdn, { provider: nextProvider, years: nextYears });
    } finally {
      setPricingLoadingFqdn(null);
    }
  }

  async function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isAuthenticated) {
      onSignIn();
      return;
    }
    if (cart.length === 0) return;

    if (!acceptedTerms) {
      setError('Accept the Terms of Service, ICANN WHOIS Privacy Disclosure, and Refund Policy to continue.');
      return;
    }

    const rawContact: RegistrantContactInput = {
      firstName,
      lastName,
      email,
      phone,
      organization,
      address,
      city,
      state: stateRegion,
      postalCode,
      country,
    };

    const validated = validateRegistrantContact(rawContact);
    if (!validated.valid) {
      setError(validated.error ?? 'Complete all required ICANN registrant contact fields.');
      return;
    }

    setSubmitting(true);
    setError(null);
    const results: CheckoutSessionResult[] = [];

    try {
      for (const item of cart) {
        const res = await createCheckoutSession({
          fqdn: item.fqdn,
          years: item.years,
          provider: item.provider,
          registrantContact: validated.contact,
          hostingTarget: hostingTarget.trim(),
        });

        await syncOrderToFirestore(res.order);
        if (res.domain) {
          await syncDomainToFirestore(res.domain);
        }
        onOrderRecorded(res.order, res.domain);
        results.push(res);

        if (!res.requiresConfiguration && res.checkoutUrl) {
          onRemoveItem(item.fqdn);
          window.location.href = res.checkoutUrl;
          return;
        }
      }

      setCheckoutOutcomes(results);
      onClearCart();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initialize domain checkout.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cart-drawer-title"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            className="fixed inset-0 bg-slate-900/50"
            aria-hidden="true"
          />
          <motion.div
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ duration: 0.22, ease: 'easeOut' }}
            className="relative z-10 bg-white w-full max-w-lg h-full flex flex-col border-l border-slate-200 shadow-2xl"
          >
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="w-5 h-5 text-[#5025D1]" aria-hidden="true" />
                <div>
                  <h2 id="cart-drawer-title" className="text-base font-bold text-slate-900">
                    Domain Cart &amp; Checkout ({cart.length})
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Cloud-synced cart · Zero local device storage
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close checkout cart"
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {checkoutOutcomes.length > 0 && (
                <div className="space-y-3">
                  {checkoutOutcomes.map((out) => (
                    <div
                      key={out.order.id}
                      className="p-4 rounded-xl border border-amber-200 bg-amber-50 space-y-2 text-xs text-amber-950"
                    >
                      <div className="flex items-center gap-2 font-bold text-sm">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                        <span className="font-mono">{out.order.fqdn}</span>
                        <span className="font-normal text-amber-800">· {out.order.provisioningStatus}</span>
                      </div>
                      <p className="leading-relaxed">{out.message}</p>
                      {out.missingVariables && out.missingVariables.length > 0 && (
                        <div className="font-mono text-[11px] bg-white/80 p-2 rounded border border-amber-200">
                          Missing server secrets: {out.missingVariables.join(', ')}
                        </div>
                      )}
                      <div className="flex items-center gap-3 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPortfolio();
                          }}
                          className="font-semibold text-[#5025D1] underline"
                        >
                          View Pending Order
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenInfrastructure();
                          }}
                          className="font-semibold text-amber-900 underline"
                        >
                          Configure Providers
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {cart.length === 0 && checkoutOutcomes.length === 0 && (
                <div className="py-16 text-center space-y-3">
                  <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-slate-900">Your domain cart is empty</p>
                  <p className="text-xs text-slate-500 max-w-xs mx-auto">
                    Search for any domain or explore our 112+ TLD catalog to add domains to your order.
                  </p>
                </div>
              )}

              {cart.length > 0 && (
                <form id="checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-5">
                  {/* Cart Items */}
                  <div className="space-y-3">
                    {cart.map((item) => {
                      const lineTotal = calculateDomainOrderTotal({
                        registerUsd: item.registerUsd,
                        renewUsd: item.renewUsd,
                        years: item.years,
                        whoisPrivacy: true,
                      });
                      return (
                        <div
                          key={item.fqdn}
                          className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/40"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="font-mono font-bold text-sm text-slate-900">
                                {item.fqdn}
                              </div>
                              <div className="text-xs text-slate-500 mt-0.5">
                                Cloudflare DNS + SSL Included · Live Registrar Pricing
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onRemoveItem(item.fqdn)}
                              aria-label={`Remove ${item.fqdn} from cart`}
                              className="p-1 text-slate-400 hover:text-red-600 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Registration Term
                              </label>
                              <select
                                value={item.years}
                                onChange={(e) =>
                                  void refreshLiveQuote(item, item.provider, Number(e.target.value))
                                }
                                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                              >
                                {[1, 2, 3, 5, 10].map((yr) => (
                                  <option key={yr} value={yr}>
                                    {yr} {yr === 1 ? 'Year' : 'Years'}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Domain Registrar
                              </label>
                              <select
                                value={item.provider}
                                onChange={(e) =>
                                  void refreshLiveQuote(
                                    item,
                                    e.target.value as PurchasableRegistrar,
                                    item.years,
                                  )
                                }
                                className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-900"
                              >
                                <option value="hostinger">Hostinger Registrar</option>
                                <option value="porkbun">Porkbun API</option>
                              </select>
                            </div>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-xs">
                            <span className="text-slate-500">
                              {pricingLoadingFqdn === item.fqdn
                                ? 'Fetching live quote...'
                                : `Renews at $${item.renewUsd.toFixed(2)}/yr`}
                            </span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              ${lineTotal.toFixed(2)} USD
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Full ICANN Registrant Contact Form */}
                  <div className="space-y-3 pt-2 border-t border-slate-200">
                    <div>
                      <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                        ICANN Registrant Contact Information
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        Required by ICANN rules for real domain ownership registration at Hostinger
                        and Porkbun.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="checkout-first-name"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          First Name *
                        </label>
                        <input
                          id="checkout-first-name"
                          type="text"
                          required
                          value={firstName}
                          onChange={(e) => setFirstName(e.target.value)}
                          placeholder="Jane"
                          className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="checkout-last-name"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Last Name *
                        </label>
                        <input
                          id="checkout-last-name"
                          type="text"
                          required
                          value={lastName}
                          onChange={(e) => setLastName(e.target.value)}
                          placeholder="Doe"
                          className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="checkout-email"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Registrant Email *
                        </label>
                        <input
                          id="checkout-email"
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@example.com"
                          className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="checkout-phone"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Phone (with country code) *
                        </label>
                        <input
                          id="checkout-phone"
                          type="tel"
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+14155550199"
                          className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-org"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Organization (Optional)
                      </label>
                      <input
                        id="checkout-org"
                        type="text"
                        value={organization}
                        onChange={(e) => setOrganization(e.target.value)}
                        placeholder="Acme Web Studio LLC"
                        className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-address"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Street Address *
                      </label>
                      <input
                        id="checkout-address"
                        type="text"
                        required
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="548 Market St"
                        className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                      />
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <div className="col-span-2 sm:col-span-1">
                        <label
                          htmlFor="checkout-city"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          City *
                        </label>
                        <input
                          id="checkout-city"
                          type="text"
                          required
                          value={city}
                          onChange={(e) => setCity(e.target.value)}
                          placeholder="San Francisco"
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="checkout-state"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          State *
                        </label>
                        <input
                          id="checkout-state"
                          type="text"
                          required
                          value={stateRegion}
                          onChange={(e) => setStateRegion(e.target.value)}
                          placeholder="CA"
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs text-slate-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="checkout-zip"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Postal *
                        </label>
                        <input
                          id="checkout-zip"
                          type="text"
                          required
                          value={postalCode}
                          onChange={(e) => setPostalCode(e.target.value)}
                          placeholder="94104"
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="checkout-country"
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Country (ISO) *
                        </label>
                        <input
                          id="checkout-country"
                          type="text"
                          required
                          maxLength={2}
                          value={country}
                          onChange={(e) => setCountry(e.target.value.toUpperCase())}
                          placeholder="US"
                          className="w-full h-9 px-2.5 bg-white border border-slate-300 rounded-lg text-xs font-mono uppercase text-slate-900"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="checkout-ip"
                        className="block text-xs font-semibold text-slate-700 mb-1"
                      >
                        Optional Origin IPv4 (Initial Cloudflare A Record)
                      </label>
                      <input
                        id="checkout-ip"
                        type="text"
                        value={hostingTarget}
                        onChange={(e) => setHostingTarget(e.target.value)}
                        placeholder="76.76.21.21"
                        className="w-full h-9 px-3 bg-white border border-slate-300 rounded-lg text-xs font-mono text-slate-900"
                      />
                    </div>
                  </div>

                  {/* Safeguards & Legal Consent */}
                  <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-2">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                      <ShieldCheck className="w-4 h-4 text-[#00B090] shrink-0" aria-hidden="true" />
                      <span>Automatic Stripe Refund &amp; Webhook Protection</span>
                    </div>
                    <p>
                      Payments settle via Stripe Checkout + Webhook. Domains purchase at the
                      registrar first before wiring Cloudflare DNS nameservers. If registrar
                      purchase fails after payment, a full automatic refund is triggered.
                    </p>
                    <label className="flex items-start gap-2 pt-1 text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptedTerms}
                        onChange={(e) => setAcceptedTerms(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-[#5025D1]"
                      />
                      <span>
                        I agree to the{' '}
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenLegal();
                          }}
                          className="font-semibold text-[#5025D1] underline"
                        >
                          Terms of Service, ICANN WHOIS Privacy Policy &amp; Refund Policy
                        </button>
                        .
                      </span>
                    </label>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800"
                    >
                      {error}
                    </div>
                  )}
                </form>
              )}
            </div>

            {/* Footer */}
            {cart.length > 0 && (
              <div className="p-6 border-t border-slate-200 bg-slate-50 space-y-4">
                <div className="space-y-1.5 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Cloudflare DNS, Edge SSL &amp; Auto-Refund Guard</span>
                    <span className="font-mono text-emerald-700 font-semibold">Included</span>
                  </div>
                  <div className="flex justify-between text-sm font-bold text-slate-900 pt-1 border-t border-slate-200">
                    <span>Order Total</span>
                    <span className="font-mono tabular-nums text-base">
                      ${totalUsd.toFixed(2)} USD
                    </span>
                  </div>
                </div>

                {!isAuthenticated ? (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="w-full h-11 bg-[#5025D1] text-white text-sm font-semibold rounded-xl hover:bg-[#431EB5] transition-colors"
                  >
                    Sign In with Google to Checkout
                  </button>
                ) : (
                  <button
                    type="submit"
                    form="checkout-form"
                    disabled={submitting}
                    className="w-full h-11 bg-[#5025D1] text-white text-sm font-semibold rounded-xl hover:bg-[#431EB5] disabled:opacity-60 transition-colors inline-flex items-center justify-center gap-2"
                  >
                    <CreditCard className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {submitting
                        ? 'Verifying Availability & Initializing Stripe...'
                        : `Complete Purchase ($${totalUsd.toFixed(2)})`}
                    </span>
                  </button>
                )}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
