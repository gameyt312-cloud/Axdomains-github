import {
  evaluateActivationReadiness,
  parseDomainQuery,
  validateDnsRecordInput,
  validateRegistrantContact,
  type RegistrantContactInput,
} from '../src/utils/domainValidation.ts';
import { queryDohRecord } from './dnsAndRdap.ts';
import {
  appendOrderEvent,
  claimOrderForProvisioning,
  getDomainByIdInternal,
  getOrderByIdInternal,
  getOrderByStripeSessionId,
  listUserDomains,
  saveDomainOrder,
  saveDomainRegistration,
  type DomainOrderRow,
  type DomainRow,
} from './db.ts';
import {
  createCloudflareDnsRecord,
  createCloudflareZone,
  deleteCloudflareZone,
  fetchRegistrarDomainDetails,
  queryLiveRegistrarAvailabilityAndPrice,
  refundStripePayment,
  registerDomainWithRegistrar,
  renewDomainWithRegistrar,
  updateRegistrarNameservers,
  verifyStripePayment,
} from './providers.ts';

export interface FulfillmentDeps {
  getOrderById: typeof getOrderByIdInternal;
  getOrderByStripeSessionId: typeof getOrderByStripeSessionId;
  claimOrderForProvisioning: typeof claimOrderForProvisioning;
  saveDomainOrder: typeof saveDomainOrder;
  saveDomainRegistration: typeof saveDomainRegistration;
  getDomainById: typeof getDomainByIdInternal;
  listUserDomains: typeof listUserDomains;
  appendOrderEvent: typeof appendOrderEvent;
  verifyStripePayment: typeof verifyStripePayment;
  refundStripePayment: typeof refundStripePayment;
  queryLiveRegistrarAvailabilityAndPrice: typeof queryLiveRegistrarAvailabilityAndPrice;
  registerDomainWithRegistrar: typeof registerDomainWithRegistrar;
  createCloudflareZone: typeof createCloudflareZone;
  deleteCloudflareZone: typeof deleteCloudflareZone;
  updateRegistrarNameservers: typeof updateRegistrarNameservers;
  fetchRegistrarDomainDetails: typeof fetchRegistrarDomainDetails;
  renewDomainWithRegistrar: typeof renewDomainWithRegistrar;
  createCloudflareDnsRecord: typeof createCloudflareDnsRecord;
  queryDohRecord: typeof queryDohRecord;
}

export const defaultFulfillmentDeps: FulfillmentDeps = {
  getOrderById: getOrderByIdInternal,
  getOrderByStripeSessionId,
  claimOrderForProvisioning,
  saveDomainOrder,
  saveDomainRegistration,
  getDomainById: getDomainByIdInternal,
  listUserDomains,
  appendOrderEvent,
  verifyStripePayment,
  refundStripePayment,
  queryLiveRegistrarAvailabilityAndPrice,
  registerDomainWithRegistrar,
  createCloudflareZone,
  deleteCloudflareZone,
  updateRegistrarNameservers,
  fetchRegistrarDomainDetails,
  renewDomainWithRegistrar,
  createCloudflareDnsRecord,
  queryDohRecord,
};

export interface FulfillmentOutcome {
  ok: boolean;
  statusCode: number;
  idempotent?: boolean;
  refunded?: boolean;
  refundId?: string;
  order?: DomainOrderRow;
  domain?: DomainRow;
  error?: string;
}

function parseStoredContact(order: DomainOrderRow): RegistrantContactInput {
  let raw: Partial<RegistrantContactInput> = {};
  if (order.registrant_contact_json) {
    try {
      raw = JSON.parse(order.registrant_contact_json) as Partial<RegistrantContactInput>;
    } catch {
      raw = {};
    }
  }
  if (!raw.firstName && order.registrant_name) {
    const parts = order.registrant_name.trim().split(/\s+/);
    raw.firstName = parts[0] || '';
    raw.lastName = parts.slice(1).join(' ') || parts[0] || '';
  }
  if (!raw.email && order.registrant_email) {
    raw.email = order.registrant_email;
  }
  return validateRegistrantContact(raw).contact;
}

export async function fulfillPaidOrder(
  params: {
    orderId?: string;
    stripeSessionId?: string;
    expectedUid?: string;
    trigger: 'webhook' | 'return' | 'admin_retry';
  },
  deps: FulfillmentDeps = defaultFulfillmentDeps,
): Promise<FulfillmentOutcome> {
  const initialOrder = params.orderId
    ? deps.getOrderById(params.orderId)
    : params.stripeSessionId
      ? deps.getOrderByStripeSessionId(params.stripeSessionId)
      : undefined;

  if (!initialOrder) {
    return { ok: false, statusCode: 404, error: 'Order not found.' };
  }
  if (params.expectedUid && initialOrder.uid !== params.expectedUid) {
    return { ok: false, statusCode: 404, error: 'Order not found for this account.' };
  }

  // Idempotent exit if already completed or refunded
  if (
    initialOrder.provisioning_status === 'Active' ||
    initialOrder.payment_status === 'refunded'
  ) {
    const existingDomain = initialOrder.domain_id
      ? deps.getDomainById(initialOrder.domain_id)
      : deps.listUserDomains(initialOrder.uid).find((d) => d.fqdn === initialOrder.fqdn);
    return {
      ok: initialOrder.provisioning_status === 'Active',
      statusCode: 200,
      idempotent: true,
      refunded: initialOrder.payment_status === 'refunded',
      refundId: initialOrder.refund_id || undefined,
      order: initialOrder,
      domain: existingDomain,
      error: initialOrder.payment_status === 'refunded' ? initialOrder.failure_reason : undefined,
    };
  }

  const claim = deps.claimOrderForProvisioning(initialOrder.id);
  if (!claim.claimed || !claim.order) {
    const current = claim.order ?? deps.getOrderById(initialOrder.id) ?? initialOrder;
    const existingDomain = current.domain_id
      ? deps.getDomainById(current.domain_id)
      : deps.listUserDomains(current.uid).find((d) => d.fqdn === current.fqdn);
    return {
      ok: current.provisioning_status === 'Active',
      statusCode: 200,
      idempotent: true,
      order: current,
      domain: existingDomain,
    };
  }

  let workingOrder = claim.order;
  const stripeRef = params.stripeSessionId || workingOrder.stripe_session_id;
  if (!stripeRef) {
    const now = new Date().toISOString();
    workingOrder = {
      ...workingOrder,
      provisioning_status: 'Failed',
      failure_reason: 'Missing Stripe Checkout session ID.',
      last_error_at: now,
      updated_at: now,
    };
    deps.saveDomainOrder(workingOrder);
    return { ok: false, statusCode: 400, order: workingOrder, error: workingOrder.failure_reason };
  }

  const paymentCheck = await deps.verifyStripePayment(stripeRef, workingOrder.total_usd);
  if (!paymentCheck.verified) {
    const now = new Date().toISOString();
    workingOrder = {
      ...workingOrder,
      payment_status: 'failed',
      provisioning_status: 'Failed',
      failure_reason: paymentCheck.error ?? 'Stripe payment verification failed.',
      last_error_at: now,
      updated_at: now,
    };
    deps.saveDomainOrder(workingOrder);
    deps.appendOrderEvent({
      orderId: workingOrder.id,
      fqdn: workingOrder.fqdn,
      eventType: 'payment_verification_failed',
      level: 'error',
      message: workingOrder.failure_reason,
      details: { trigger: params.trigger },
    });
    return { ok: false, statusCode: 402, order: workingOrder, error: workingOrder.failure_reason };
  }

  const paymentIntentId = paymentCheck.paymentIntentId || workingOrder.payment_intent_id || '';
  const nowPaid = new Date().toISOString();
  workingOrder = {
    ...workingOrder,
    payment_status: 'paid',
    stripe_session_id: stripeRef,
    payment_intent_id: paymentIntentId,
    updated_at: nowPaid,
  };
  deps.saveDomainOrder(workingOrder);
  deps.appendOrderEvent({
    orderId: workingOrder.id,
    fqdn: workingOrder.fqdn,
    eventType: 'payment_verified',
    level: 'info',
    message: `Stripe payment settled ($${paymentCheck.amountPaidUsd.toFixed(2)}) via ${params.trigger}.`,
    details: { paymentIntentId },
  });

  // Helper to automatically issue a Stripe refund if registrar purchase/renewal fails after payment
  const failWithRefund = async (reason: string, statusCode = 502): Promise<FulfillmentOutcome> => {
    const errNow = new Date().toISOString();
    let paymentStatus = 'paid';
    let refundId = workingOrder.refund_id || '';
    let finalReason = reason;

    if (paymentIntentId) {
      const refund = await deps.refundStripePayment({
        paymentIntentId,
        orderId: workingOrder.id,
        reason,
      });
      if (refund.ok && refund.refundId) {
        paymentStatus = 'refunded';
        refundId = refund.refundId;
        finalReason = `${reason} Automatic Stripe refund issued (${refundId}).`;
        deps.appendOrderEvent({
          orderId: workingOrder.id,
          fqdn: workingOrder.fqdn,
          eventType: 'stripe_auto_refund_issued',
          level: 'warn',
          message: finalReason,
          details: { refundId, paymentIntentId },
        });
      } else {
        paymentStatus = 'refund_failed';
        finalReason = `${reason} Automatic refund failed (${refund.error ?? 'unknown error'}).`;
        deps.appendOrderEvent({
          orderId: workingOrder.id,
          fqdn: workingOrder.fqdn,
          eventType: 'stripe_auto_refund_failed',
          level: 'error',
          message: finalReason,
          details: { paymentIntentId, error: refund.error },
        });
      }
    }

    workingOrder = {
      ...workingOrder,
      payment_status: paymentStatus,
      provisioning_status: 'Failed',
      refund_id: refundId,
      failure_reason: finalReason,
      retry_count: (workingOrder.retry_count ?? 0) + 1,
      last_error_at: errNow,
      updated_at: errNow,
    };
    deps.saveDomainOrder(workingOrder);

    return {
      ok: false,
      statusCode,
      refunded: paymentStatus === 'refunded',
      refundId: refundId || undefined,
      order: workingOrder,
      error: finalReason,
    };
  };

  // Branch A: Domain Renewal Order
  if (workingOrder.order_type === 'renew') {
    const targetDomain = workingOrder.domain_id
      ? deps.getDomainById(workingOrder.domain_id)
      : deps.listUserDomains(workingOrder.uid).find((d) => d.fqdn === workingOrder.fqdn);

    if (!targetDomain) {
      return failWithRefund('Original domain record not found for renewal order.', 404);
    }

    const renewRes = await deps.renewDomainWithRegistrar({
      fqdn: workingOrder.fqdn,
      years: workingOrder.years,
      provider: workingOrder.provider,
    });

    if (!renewRes.ok) {
      return failWithRefund(renewRes.error ?? 'Registrar domain renewal failed.', 502);
    }

    const now = new Date().toISOString();
    const baseTime = Math.max(Date.now(), new Date(targetDomain.expires_at).getTime() || Date.now());
    const fallbackExpiry = new Date(
      baseTime + workingOrder.years * 365 * 24 * 60 * 60 * 1000,
    ).toISOString();
    const realExpiresAt = renewRes.expiresAt || fallbackExpiry;

    const updatedDomain: DomainRow = {
      ...targetDomain,
      status: 'Active',
      expires_at: realExpiresAt,
      registrar_tx_id: renewRes.txId || targetDomain.registrar_tx_id,
      verification_summary: `Renewed for ${workingOrder.years} yr(s). Real expiry: ${realExpiresAt.slice(0, 10)}.`,
      failure_reason: '',
      updated_at: now,
    };
    deps.saveDomainRegistration(updatedDomain);

    workingOrder = {
      ...workingOrder,
      provisioning_status: 'Active',
      failure_reason: '',
      updated_at: now,
    };
    deps.saveDomainOrder(workingOrder);
    deps.appendOrderEvent({
      orderId: workingOrder.id,
      fqdn: workingOrder.fqdn,
      eventType: 'domain_renewed',
      level: 'info',
      message: `Domain ${workingOrder.fqdn} renewed until ${realExpiresAt}.`,
      details: { txId: renewRes.txId },
    });

    return { ok: true, statusCode: 200, order: workingOrder, domain: updatedDomain };
  }

  // Branch B: New Domain Registration Order
  // Step 1: Re-check live registrar availability right before purchasing (#8)
  const providerChoice = workingOrder.provider === 'porkbun' ? 'porkbun' : 'hostinger';
  const liveQuote = await deps.queryLiveRegistrarAvailabilityAndPrice({
    fqdn: workingOrder.fqdn,
    preferredProvider: providerChoice,
    years: workingOrder.years,
  });
  if (liveQuote.registrarQueried && liveQuote.available === false) {
    return failWithRefund(
      `${workingOrder.fqdn} became unavailable at ${liveQuote.source} prior to registration.`,
      409,
    );
  }

  // Step 2: Register with Registrar FIRST (BEFORE creating Cloudflare zone #4)
  const contact = parseStoredContact(workingOrder);
  const registrarResult = await deps.registerDomainWithRegistrar({
    fqdn: workingOrder.fqdn,
    years: workingOrder.years,
    preferredProvider: workingOrder.provider,
    registrantContact: contact,
  });

  if (!registrarResult.ok || !registrarResult.txId) {
    return failWithRefund(registrarResult.error ?? 'Registrar domain purchase failed.', 502);
  }

  deps.appendOrderEvent({
    orderId: workingOrder.id,
    fqdn: workingOrder.fqdn,
    eventType: 'registrar_purchased',
    level: 'info',
    message: `Registrar purchase succeeded at ${registrarResult.provider} (tx: ${registrarResult.txId}).`,
    details: { txId: registrarResult.txId, whoisProfileId: registrarResult.whoisProfileId },
  });

  // Step 3: Create Cloudflare DNS Zone ONLY AFTER registrar purchase succeeds (#4)
  const zoneResult = await deps.createCloudflareZone(workingOrder.fqdn);
  const parsed = parseDomainQuery(workingOrder.fqdn);
  const domainId =
    workingOrder.domain_id || `dom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  // Fetch real expiry from registrar portfolio (#10)
  const registrarDetails = await deps.fetchRegistrarDomainDetails({
    fqdn: workingOrder.fqdn,
    provider: registrarResult.provider,
  });
  const now = new Date().toISOString();
  const realExpiresAt =
    registrarDetails.expiresAt ||
    new Date(Date.now() + workingOrder.years * 365 * 24 * 60 * 60 * 1000).toISOString();

  if (!zoneResult.ok || !zoneResult.zone) {
    const zoneError = `Domain was purchased at ${registrarResult.provider} (tx: ${registrarResult.txId}), but Cloudflare zone setup failed: ${zoneResult.error ?? 'Unknown Cloudflare error'}.`;
    const failedDomain: DomainRow = {
      id: domainId,
      uid: workingOrder.uid,
      fqdn: workingOrder.fqdn,
      kind: 'premium',
      parent_zone: parsed.parentZone,
      status: 'DNS Configuration',
      provider: registrarResult.provider,
      registrar_tx_id: registrarResult.txId,
      cloudflare_zone_id: '',
      nameservers_json: JSON.stringify(registrarDetails.nameservers ?? []),
      ssl_status: 'Unverified',
      hosting_mode: 'custom_dns',
      hosting_target: workingOrder.hosting_target,
      verification_step: 1,
      verification_summary: zoneError,
      failure_reason: zoneError,
      credits_spent: 0,
      price_usd: workingOrder.total_usd,
      expires_at: realExpiresAt,
      created_at: now,
      updated_at: now,
    };
    deps.saveDomainRegistration(failedDomain);

    workingOrder = {
      ...workingOrder,
      domain_id: domainId,
      provisioning_status: 'Failed',
      failure_reason: zoneError,
      last_error_at: now,
      updated_at: now,
    };
    deps.saveDomainOrder(workingOrder);
    deps.appendOrderEvent({
      orderId: workingOrder.id,
      fqdn: workingOrder.fqdn,
      eventType: 'cloudflare_zone_failed',
      level: 'error',
      message: zoneError,
      details: { registrarTxId: registrarResult.txId },
    });
    return {
      ok: false,
      statusCode: 502,
      order: workingOrder,
      domain: failedDomain,
      error: zoneError,
    };
  }

  // Step 4: Set Registrar Nameservers to Cloudflare's Assigned Nameservers (#1, #2, #4)
  const nsResult = await deps.updateRegistrarNameservers({
    fqdn: workingOrder.fqdn,
    provider: registrarResult.provider,
    nameservers: zoneResult.zone.name_servers,
  });

  if (!nsResult.ok) {
    // Clean up newly created Cloudflare zone so we don't leave an orphan broken zone behind (#4)
    await deps.deleteCloudflareZone(zoneResult.zone.id).catch(() => undefined);
    const nsError = `Domain was registered (tx: ${registrarResult.txId}), but updating nameservers at ${registrarResult.provider} failed: ${nsResult.error ?? 'Unknown error'}. Orphan Cloudflare zone cleaned up for safe retry.`;

    const nsFailedDomain: DomainRow = {
      id: domainId,
      uid: workingOrder.uid,
      fqdn: workingOrder.fqdn,
      kind: 'premium',
      parent_zone: parsed.parentZone,
      status: 'DNS Configuration',
      provider: registrarResult.provider,
      registrar_tx_id: registrarResult.txId,
      cloudflare_zone_id: '',
      nameservers_json: JSON.stringify(zoneResult.zone.name_servers),
      ssl_status: 'Pending',
      hosting_mode: 'custom_dns',
      hosting_target: workingOrder.hosting_target,
      verification_step: 1,
      verification_summary: nsError,
      failure_reason: nsError,
      credits_spent: 0,
      price_usd: workingOrder.total_usd,
      expires_at: realExpiresAt,
      created_at: now,
      updated_at: now,
    };
    deps.saveDomainRegistration(nsFailedDomain);

    workingOrder = {
      ...workingOrder,
      domain_id: domainId,
      provisioning_status: 'Failed',
      failure_reason: nsError,
      last_error_at: now,
      updated_at: now,
    };
    deps.saveDomainOrder(workingOrder);
    deps.appendOrderEvent({
      orderId: workingOrder.id,
      fqdn: workingOrder.fqdn,
      eventType: 'nameserver_update_failed_zone_cleaned',
      level: 'error',
      message: nsError,
      details: { registrarTxId: registrarResult.txId, cleanedZoneId: zoneResult.zone.id },
    });
    return {
      ok: false,
      statusCode: 502,
      order: workingOrder,
      domain: nsFailedDomain,
      error: nsError,
    };
  }

  // Step 5: Create Optional Initial A Record + DoH Verification + Persist Real Domain
  let recordsCreated = false;
  if (workingOrder.hosting_target) {
    const validation = validateDnsRecordInput({
      type: 'A',
      name: workingOrder.fqdn,
      content: workingOrder.hosting_target,
      ttl: 300,
    });
    if (validation.valid) {
      const rec = await deps.createCloudflareDnsRecord(zoneResult.zone.id, {
        type: 'A',
        name: workingOrder.fqdn,
        content: workingOrder.hosting_target,
        ttl: 300,
        proxied: true,
      });
      recordsCreated = rec.ok;
    }
  }

  const doh = await deps.queryDohRecord(workingOrder.fqdn, 'NS');
  const propagated = doh.answers.length > 0;

  const evaluation = evaluateActivationReadiness({
    registrarOrZoneAuthorized: true,
    dnsZoneConfigured: true,
    requiredRecordsCreated: recordsCreated || !workingOrder.hosting_target,
    publicDnsPropagated: propagated,
    databaseSaved: true,
  });

  const domainRow: DomainRow = {
    id: domainId,
    uid: workingOrder.uid,
    fqdn: workingOrder.fqdn,
    kind: 'premium',
    parent_zone: parsed.parentZone,
    status: evaluation.nextStatus,
    provider: registrarResult.provider,
    registrar_tx_id: registrarResult.txId,
    cloudflare_zone_id: zoneResult.zone.id,
    nameservers_json: JSON.stringify(zoneResult.zone.name_servers),
    ssl_status: propagated ? 'Active' : 'Pending',
    hosting_mode: 'custom_dns',
    hosting_target: workingOrder.hosting_target,
    verification_step: evaluation.completedSteps,
    verification_summary: evaluation.summary,
    failure_reason: '',
    credits_spent: 0,
    price_usd: workingOrder.total_usd,
    expires_at: realExpiresAt,
    created_at: now,
    updated_at: now,
  };
  deps.saveDomainRegistration(domainRow);

  workingOrder = {
    ...workingOrder,
    domain_id: domainId,
    provisioning_status: evaluation.nextStatus === 'Active' ? 'Active' : 'DNS Configuration',
    failure_reason: '',
    updated_at: now,
  };
  deps.saveDomainOrder(workingOrder);

  deps.appendOrderEvent({
    orderId: workingOrder.id,
    fqdn: workingOrder.fqdn,
    eventType: 'order_fulfilled',
    level: 'info',
    message: `Provisioned ${workingOrder.fqdn} (${domainRow.status}) expiring ${realExpiresAt.slice(0, 10)}.`,
    details: {
      provider: registrarResult.provider,
      txId: registrarResult.txId,
      zoneId: zoneResult.zone.id,
      propagated,
    },
  });

  return { ok: true, statusCode: 200, order: workingOrder, domain: domainRow };
}
