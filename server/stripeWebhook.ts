import crypto from 'node:crypto';

export function verifyStripeWebhookSignature(
  rawBody: Buffer | string,
  signatureHeader: string | undefined,
  webhookSecret: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): { valid: boolean; error?: string } {
  if (!webhookSecret || !webhookSecret.trim()) {
    return { valid: false, error: 'STRIPE_WEBHOOK_SECRET is not configured.' };
  }
  if (!signatureHeader || !signatureHeader.trim()) {
    return { valid: false, error: 'Missing Stripe-Signature header.' };
  }

  const parts = signatureHeader.split(',').map((part) => part.trim());
  let timestampStr = '';
  const signatures: string[] = [];

  for (const part of parts) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex);
    const value = part.slice(eqIndex + 1);
    if (key === 't') timestampStr = value;
    else if (key === 'v1' && value) signatures.push(value);
  }

  const timestamp = Number(timestampStr);
  if (!Number.isFinite(timestamp) || timestamp <= 0 || signatures.length === 0) {
    return { valid: false, error: 'Malformed Stripe-Signature header.' };
  }

  const toleranceSeconds = 300;
  if (Math.abs(nowSec - timestamp) > toleranceSeconds) {
    return { valid: false, error: 'Stripe webhook timestamp outside replay tolerance.' };
  }

  const payloadString = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  const signedPayload = `${timestamp}.${payloadString}`;
  const expectedHmac = crypto
    .createHmac('sha256', webhookSecret.trim())
    .update(signedPayload, 'utf8')
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHmac, 'hex');
  for (const sig of signatures) {
    if (!/^[0-9a-fA-F]+$/.test(sig) || sig.length !== expectedHmac.length) {
      continue;
    }
    const candidateBuf = Buffer.from(sig, 'hex');
    if (candidateBuf.length === expectedBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
      return { valid: true };
    }
  }

  return { valid: false, error: 'Stripe webhook signature mismatch.' };
}
