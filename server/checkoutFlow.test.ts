import crypto from 'node:crypto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyStripeWebhookSignature } from './stripeWebhook';
import { fulfillPaidOrder, type FulfillmentDeps } from './orderFulfillment';
import type { DomainOrderRow, DomainRow } from './db';

function makeOrder(overrides: Partial<DomainOrderRow> = {}): DomainOrderRow {
  return {
    id: 'ord_test_1',
    uid: 'user_1',
    fqdn: 'axtestbrand.com',
    years: 1,
    provider: 'porkbun',
    total_usd: 11.08,
    payment_status: 'pending_payment',
    provisioning_status: 'Pending Registration',
    stripe_session_id: 'cs_test_123',
    failure_reason: '',
    registrant_name: 'Jane Doe',
    registrant_email: 'jane@example.com',
    hosting_target: '76.76.21.21',
    order_type: 'register',
    domain_id: '',
    registrant_contact_json: JSON.stringify({
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@example.com',
      phone: '+14155550199',
      address: '548 Market St',
      city: 'San Francisco',
      state: 'CA',
      postalCode: '94104',
      country: 'US',
      organization: 'AX Studio',
    }),
    payment_intent_id: '',
    refund_id: '',
    retry_count: 0,
    last_error_at: '',
    created_at: '2026-11-27T00:00:00.000Z',
    updated_at: '2026-11-27T00:00:00.000Z',
    ...overrides,
  };
}

function createHarness(initialOrder: DomainOrderRow, initialDomain?: DomainRow) {
  const orders = new Map<string, DomainOrderRow>([[initialOrder.id, initialOrder]]);
  const domains = new Map<string, DomainRow>();
  if (initialDomain) domains.set(initialDomain.id, initialDomain);
  const callOrder: string[] = [];
  const events: Array<{ eventType: string; level: string; message: string }> = [];

  const deps: FulfillmentDeps = {
    getOrderById: (id) => orders.get(id),
    getOrderByStripeSessionId: (sid) =>
      Array.from(orders.values()).find((o) => o.stripe_session_id === sid),
    claimOrderForProvisioning: (id) => {
      const ord = orders.get(id);
      if (!ord) return { claimed: false };
      if (
        ord.provisioning_status === 'Registration Processing' ||
        ord.provisioning_status === 'Active' ||
        ord.payment_status === 'refunded'
      ) {
        return { claimed: false, order: ord };
      }
      const next = { ...ord, provisioning_status: 'Registration Processing' };
      orders.set(id, next);
      return { claimed: true, order: next };
    },
    saveDomainOrder: (row) => {
      orders.set(row.id, row);
    },
    saveDomainRegistration: (row) => {
      callOrder.push('saveDomainRegistration');
      domains.set(row.id, row);
    },
    getDomainById: (id) => domains.get(id),
    listUserDomains: (uid) => Array.from(domains.values()).filter((d) => d.uid === uid),
    appendOrderEvent: (ev) => {
      events.push({ eventType: ev.eventType, level: ev.level, message: ev.message });
    },
    verifyStripePayment: async () => {
      callOrder.push('verifyStripePayment');
      return { verified: true, paymentStatus: 'paid', paymentIntentId: 'pi_123', amountPaidUsd: 11.08 };
    },
    refundStripePayment: async () => {
      callOrder.push('refundStripePayment');
      return { ok: true, refundId: 're_auto_999' };
    },
    queryLiveRegistrarAvailabilityAndPrice: async () => {
      callOrder.push('queryLiveRegistrarAvailabilityAndPrice');
      return {
        provider: 'porkbun',
        registrarQueried: true,
        available: true,
        registerUsd: 11.08,
        renewUsd: 11.08,
        source: 'porkbun',
      };
    },
    registerDomainWithRegistrar: async () => {
      callOrder.push('registerDomainWithRegistrar');
      return { ok: true, provider: 'porkbun', txId: 'pb-tx-42' };
    },
    createCloudflareZone: async (fqdn) => {
      callOrder.push('createCloudflareZone');
      return {
        ok: true,
        zone: {
          id: 'cf-zone-777',
          name: fqdn,
          status: 'pending',
          name_servers: ['ns1.cloudflare.com', 'ns2.cloudflare.com'],
        },
      };
    },
    deleteCloudflareZone: async () => {
      callOrder.push('deleteCloudflareZone');
      return { ok: true };
    },
    updateRegistrarNameservers: async () => {
      callOrder.push('updateRegistrarNameservers');
      return { ok: true };
    },
    fetchRegistrarDomainDetails: async () => {
      callOrder.push('fetchRegistrarDomainDetails');
      return {
        ok: true,
        expiresAt: '2028-04-15T00:00:00.000Z',
        nameservers: ['ns1.cloudflare.com', 'ns2.cloudflare.com'],
      };
    },
    renewDomainWithRegistrar: async () => {
      callOrder.push('renewDomainWithRegistrar');
      return { ok: true, txId: 'pb-renew-1', expiresAt: '2029-04-15T00:00:00.000Z' };
    },
    createCloudflareDnsRecord: async () => {
      callOrder.push('createCloudflareDnsRecord');
      return { ok: true, recordId: 'rec_1' };
    },
    queryDohRecord: async () => {
      callOrder.push('queryDohRecord');
      return {
        statusCode: 0,
        answers: [{ name: 'axtestbrand.com', type: 2, typeName: 'NS', TTL: 300, data: 'ns1.cloudflare.com.' }],
        provider: 'cloudflare-doh',
      };
    },
  };

  return { orders, domains, callOrder, events, deps };
}

test('verifyStripeWebhookSignature validates authentic HMAC-SHA256 signatures and rejects invalid/expired payloads', () => {
  const secret = 'whsec_test_secret_123';
  const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed' });
  const nowSec = 1_760_000_000;
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${nowSec}.${payload}`, 'utf8')
    .digest('hex');

  const valid = verifyStripeWebhookSignature(
    Buffer.from(payload, 'utf8'),
    `t=${nowSec},v1=${sig}`,
    secret,
    nowSec + 10,
  );
  assert.equal(valid.valid, true);

  const tampered = verifyStripeWebhookSignature(
    Buffer.from(`${payload} `, 'utf8'),
    `t=${nowSec},v1=${sig}`,
    secret,
    nowSec + 10,
  );
  assert.equal(tampered.valid, false);

  const expired = verifyStripeWebhookSignature(
    Buffer.from(payload, 'utf8'),
    `t=${nowSec},v1=${sig}`,
    secret,
    nowSec + 400,
  );
  assert.equal(expired.valid, false);

  const missing = verifyStripeWebhookSignature(payload, undefined, secret, nowSec);
  assert.equal(missing.valid, false);
});

test('fulfillPaidOrder executes register -> Cloudflare zone -> updateNs in order and persists real registrar expiry', async () => {
  const order = makeOrder();
  const { callOrder, deps } = createHarness(order);

  const res = await fulfillPaidOrder({ orderId: order.id, trigger: 'webhook' }, deps);
  assert.equal(res.ok, true);
  assert.equal(res.domain?.status, 'Active');
  assert.equal(res.domain?.expires_at, '2028-04-15T00:00:00.000Z');
  assert.equal(res.order?.payment_status, 'paid');

  assert.deepEqual(callOrder.slice(0, 7), [
    'verifyStripePayment',
    'queryLiveRegistrarAvailabilityAndPrice',
    'registerDomainWithRegistrar',
    'createCloudflareZone',
    'fetchRegistrarDomainDetails',
    'updateRegistrarNameservers',
    'createCloudflareDnsRecord',
  ]);
});

test('fulfillPaidOrder is idempotent when invoked twice by webhook + redirect return', async () => {
  const order = makeOrder();
  let purchaseCount = 0;
  const harness = createHarness(order);
  const baseRegister = harness.deps.registerDomainWithRegistrar;
  harness.deps.registerDomainWithRegistrar = async (input) => {
    purchaseCount += 1;
    return baseRegister(input);
  };

  const [first, second] = await Promise.all([
    fulfillPaidOrder({ orderId: order.id, trigger: 'webhook' }, harness.deps),
    fulfillPaidOrder({ orderId: order.id, trigger: 'return' }, harness.deps),
  ]);

  assert.equal(purchaseCount, 1);
  assert.equal(first.ok || second.ok, true);
  assert.equal(first.idempotent || second.idempotent, true);
});

test('fulfillPaidOrder refunds Stripe automatically and skips Cloudflare zone creation when registrar purchase fails', async () => {
  const order = makeOrder();
  const harness = createHarness(order);
  harness.deps.registerDomainWithRegistrar = async () => ({
    ok: false,
    provider: 'porkbun',
    error: 'Insufficient account credit balance in Porkbun',
  });

  const res = await fulfillPaidOrder({ orderId: order.id, trigger: 'webhook' }, harness.deps);
  assert.equal(res.ok, false);
  assert.equal(res.refunded, true);
  assert.equal(res.refundId, 're_auto_999');
  assert.equal(res.order?.payment_status, 'refunded');
  assert.equal(harness.callOrder.includes('createCloudflareZone'), false);
  assert.equal(harness.callOrder.includes('refundStripePayment'), true);
});

test('fulfillPaidOrder deletes newly created Cloudflare zone if nameserver update fails', async () => {
  const order = makeOrder();
  const harness = createHarness(order);
  harness.deps.updateRegistrarNameservers = async () => ({
    ok: false,
    error: 'Porkbun updateNs rejected nameservers',
  });

  const res = await fulfillPaidOrder({ orderId: order.id, trigger: 'webhook' }, harness.deps);
  assert.equal(res.ok, false);
  assert.equal(harness.callOrder.includes('createCloudflareZone'), true);
  assert.equal(harness.callOrder.includes('deleteCloudflareZone'), true);
  assert.equal(res.domain?.cloudflare_zone_id, '');
});

test('fulfillPaidOrder processes domain renewal orders and refunds on renewal failure', async () => {
  const existingDomain: DomainRow = {
    id: 'dom_existing_1',
    uid: 'user_1',
    fqdn: 'axtestbrand.com',
    kind: 'premium',
    parent_zone: 'com',
    status: 'Active',
    provider: 'hostinger',
    registrar_tx_id: 'host-1',
    cloudflare_zone_id: 'cf-1',
    nameservers_json: '["ns1.cloudflare.com","ns2.cloudflare.com"]',
    ssl_status: 'Active',
    hosting_mode: 'custom_dns',
    hosting_target: '',
    verification_step: 5,
    verification_summary: 'Active',
    failure_reason: '',
    credits_spent: 0,
    price_usd: 11.08,
    expires_at: '2027-04-15T00:00:00.000Z',
    created_at: '2026-04-15T00:00:00.000Z',
    updated_at: '2026-04-15T00:00:00.000Z',
  };
  const renewOrder = makeOrder({
    id: 'ord_renew_1',
    order_type: 'renew',
    domain_id: existingDomain.id,
    provider: 'hostinger',
  });
  const harness = createHarness(renewOrder, existingDomain);
  const res = await fulfillPaidOrder({ orderId: renewOrder.id, trigger: 'webhook' }, harness.deps);
  assert.equal(res.ok, true);
  assert.equal(res.domain?.expires_at, '2029-04-15T00:00:00.000Z');

  const failRenewOrder = makeOrder({
    id: 'ord_renew_fail',
    order_type: 'renew',
    domain_id: existingDomain.id,
    provider: 'hostinger',
  });
  const failHarness = createHarness(failRenewOrder, existingDomain);
  failHarness.deps.renewDomainWithRegistrar = async () => ({
    ok: false,
    error: 'Hostinger subscription renewal declined',
  });
  const failRes = await fulfillPaidOrder(
    { orderId: failRenewOrder.id, trigger: 'webhook' },
    failHarness.deps,
  );
  assert.equal(failRes.ok, false);
  assert.equal(failRes.refunded, true);
  assert.equal(failRes.order?.payment_status, 'refunded');
});
