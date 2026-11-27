import test from 'node:test';
import assert from 'node:assert/strict';
import { DOMAIN_TLD_CATALOG } from './domainCatalog';
import {
  isValidZoneSecurityLevel,
  isValidZoneSslMode,
  makeCloudDocId,
  sanitizeGeneratedSiteHtml,
} from './aiSiteUtils';
import {
  ADS_REQUIRED_FOR_SUBDOMAIN,
  AD_CREDITS_PER_WATCH,
  AXDOMAINS_PARENT_ZONES,
  PURCHASABLE_REGISTRARS,
  SUBDOMAIN_CREDIT_COST,
  calculateDomainOrderTotal,
  evaluateActivationReadiness,
  isAbusiveSubdomainPrefix,
  isSupportedPurchasableRegistrar,
  normalizePurchasableRegistrar,
  normalizeRegistrantContact,
  parseDomainQuery,
  usdToPennies,
  validateDnsRecordInput,
  validateRegistrantContact,
} from './domainValidation';

test('Catalog contains 100+ distinct real TLDs and 12 AXDOMAINS subdomain zones', () => {
  const uniqueTlds = new Set(DOMAIN_TLD_CATALOG.map((e) => e.tld));
  assert.ok(uniqueTlds.size >= 100, `Expected >= 100 TLDs, got ${uniqueTlds.size}`);
  assert.equal(uniqueTlds.size, DOMAIN_TLD_CATALOG.length, 'Catalog TLDs must be unique');
  assert.equal(AXDOMAINS_PARENT_ZONES.length, 12);
});

test('Only hostinger and porkbun are exposed as purchasable registrars across catalog', () => {
  assert.deepEqual([...PURCHASABLE_REGISTRARS], ['hostinger', 'porkbun']);
  assert.equal(isSupportedPurchasableRegistrar('hostinger'), true);
  assert.equal(isSupportedPurchasableRegistrar('porkbun'), true);
  assert.equal(isSupportedPurchasableRegistrar('cloudflare'), false);
  assert.equal(isSupportedPurchasableRegistrar('namecheap'), false);
  assert.equal(normalizePurchasableRegistrar('cloudflare'), 'hostinger');
  for (const entry of DOMAIN_TLD_CATALOG) {
    for (const p of entry.providers) {
      assert.ok(p === 'Hostinger' || p === 'Porkbun', `Unexpected catalog provider ${p}`);
    }
  }
});

test('Ad-reward economy requires exactly 100 watched ads at 10 credits each for 1,000 credits', () => {
  assert.equal(AD_CREDITS_PER_WATCH, 10);
  assert.equal(ADS_REQUIRED_FOR_SUBDOMAIN, 100);
  assert.equal(AD_CREDITS_PER_WATCH * ADS_REQUIRED_FOR_SUBDOMAIN, SUBDOMAIN_CREDIT_COST);
});

test('parseDomainQuery recognizes all AXDOMAINS parent zones and 100+ catalog TLDs', () => {
  for (const zone of AXDOMAINS_PARENT_ZONES) {
    const res = parseDomainQuery(`https://mywebsite.${zone}/about`);
    assert.equal(res.valid, true, `Expected ${zone} subdomain to be valid`);
    assert.equal(res.kind, 'subdomain');
    assert.equal(res.creditCost, SUBDOMAIN_CREDIT_COST);
  }

  for (const sample of ['brand.dev', 'shopfast.store', 'venture.capital', 'studio.design', 'code.sh']) {
    const res = parseDomainQuery(sample);
    assert.equal(res.valid, true);
    assert.equal(res.kind, 'premium');
    assert.ok(res.priceUsd > 0);
  }
});

test('calculateDomainOrderTotal and usdToPennies convert currency accurately', () => {
  assert.equal(calculateDomainOrderTotal({ registerUsd: 9.99, renewUsd: 13.99, years: 1 }), 9.99);
  assert.equal(calculateDomainOrderTotal({ registerUsd: 9.99, renewUsd: 13.99, years: 3 }), 37.97);
  assert.equal(usdToPennies(11.08), 1108);
  assert.equal(usdToPennies(9.99), 999);
});

test('parseDomainQuery blocks reserved labels, multi-level subdomains, and phishing/punycode prefixes', () => {
  const reserved = parseDomainQuery('hostinger.axdomains.net');
  assert.equal(reserved.valid, false);
  assert.match(reserved.error ?? '', /reserved/i);

  const multiLevel = parseDomainQuery('a.b.axdomains.net');
  assert.equal(multiLevel.valid, false);

  const phishing = parseDomainQuery('paypal-login.axdomains.net');
  assert.equal(phishing.valid, false);
  assert.match(phishing.error ?? '', /restricted/i);

  assert.ok(isAbusiveSubdomainPrefix('xn--pple-43d') !== null);
  assert.equal(isAbusiveSubdomainPrefix('mycoolstartup'), null);
});

test('validateRegistrantContact validates and normalizes full ICANN contact fields', () => {
  const normalized = normalizeRegistrantContact({
    firstName: ' Jane ',
    lastName: ' Doe ',
    email: ' JANE@EXAMPLE.COM ',
    phone: '14155550199',
    address: '548 Market St',
    city: 'San Francisco',
    state: 'CA',
    postalCode: '94104',
    country: 'us',
  });
  assert.equal(normalized.email, 'jane@example.com');
  assert.equal(normalized.phone, '+14155550199');
  assert.equal(normalized.country, 'US');

  const valid = validateRegistrantContact(normalized);
  assert.equal(valid.valid, true);

  const missingAddress = validateRegistrantContact({ ...normalized, address: '12' });
  assert.equal(missingAddress.valid, false);

  const badCountry = validateRegistrantContact({ ...normalized, country: 'USA' });
  assert.equal(badCountry.valid, false);
});

test('validateDnsRecordInput enforces A, AAAA, CNAME, MX, and TXT rules', () => {
  assert.equal(validateDnsRecordInput({ type: 'A', name: '@', content: '76.76.21.21', ttl: 300 }).valid, true);
  assert.equal(validateDnsRecordInput({ type: 'A', name: '@', content: '127.0.0.1', ttl: 300 }).valid, false);
  assert.equal(validateDnsRecordInput({ type: 'AAAA', name: '@', content: '2606:4700:4700::1111', ttl: 300 }).valid, true);
  assert.equal(validateDnsRecordInput({ type: 'CNAME', name: 'www', content: 'cname.vercel-dns.com', ttl: 300 }).valid, true);
  assert.equal(validateDnsRecordInput({ type: 'MX', name: '@', content: 'mx1.forwardemail.net', ttl: 3600, priority: 10 }).valid, true);
  assert.equal(validateDnsRecordInput({ type: 'TXT', name: '@', content: 'v=spf1 include:_spf.mx.cloudflare.net ~all', ttl: 300 }).valid, true);
});

test('evaluateActivationReadiness only marks Active when all 5 verification checks pass', () => {
  const pending = evaluateActivationReadiness({
    registrarOrZoneAuthorized: false,
    dnsZoneConfigured: false,
    requiredRecordsCreated: false,
    publicDnsPropagated: false,
    databaseSaved: false,
  });
  assert.equal(pending.canActivate, false);
  assert.equal(pending.nextStatus, 'Pending Registration');

  const active = evaluateActivationReadiness({
    registrarOrZoneAuthorized: true,
    dnsZoneConfigured: true,
    requiredRecordsCreated: true,
    publicDnsPropagated: true,
    databaseSaved: true,
  });
  assert.equal(active.canActivate, true);
  assert.equal(active.nextStatus, 'Active');
  assert.equal(active.completedSteps, 5);
});

test('sanitizeGeneratedSiteHtml strips script tags and inline handlers while preserving valid HTML5', () => {
  const dirty = '<html><body><h1 onclick="alert(1)">Hello</h1><script>evil()</script><a href="javascript:alert(2)">Go</a></body></html>';
  const clean = sanitizeGeneratedSiteHtml(dirty);
  assert.ok(!/<script/i.test(clean));
  assert.ok(!/onclick=/i.test(clean));
  assert.ok(!/javascript:/i.test(clean));
  assert.match(clean, /^<!doctype html>/i);
});

test('Cloudflare zone validators and Firestore doc ID sanitizer enforce valid constraints', () => {
  assert.equal(isValidZoneSslMode('strict'), true);
  assert.equal(isValidZoneSslMode('invalid'), false);
  assert.equal(isValidZoneSecurityLevel('under_attack'), true);
  assert.equal(isValidZoneSecurityLevel('bogus'), false);
  const docId = makeCloudDocId('uid-123', 'mygame.axdomains.net');
  assert.match(docId, /^[a-zA-Z0-9_-]+$/);
});
