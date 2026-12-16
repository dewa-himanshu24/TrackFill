/**
 * Razorpay webhooks (ADR 0022): HMAC-SHA256 of the raw body, hex, in `X-Razorpay-Signature`; the
 * event id in `x-razorpay-event-id`. Shared by the Razorpay adapter and the fake provider, which
 * sends events in the same shape so the same code is exercised.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import type { SubscriptionStatus } from '@trackfill/shared';
import { z } from 'zod';

import { WebhookSignatureError } from '../errors.ts';
import type { BillingEvent, PeriodChange, SubscriptionChange, WebhookHeaders } from './provider.ts';

export function signRazorpayBody(rawBody: Buffer | string, secret: string): string {
  return createHmac('sha256', secret).update(rawBody).digest('hex');
}

function header(headers: WebhookHeaders, name: string): string | undefined {
  const value = headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function verify(rawBody: Buffer, signature: string | undefined, secret: string): void {
  const expected = Buffer.from(signRazorpayBody(rawBody, secret), 'hex');
  const given = Buffer.from(signature ?? '', 'hex');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new WebhookSignatureError('Invalid webhook signature');
  }
}

const seconds = z.number().int().positive();
const subscriptionEntity = z.object({
  id: z.string().min(1),
  status: z.string(),
  current_end: seconds.nullable().optional(),
  ended_at: seconds.nullable().optional(),
});
const envelope = z.object({
  event: z.string().min(1),
  created_at: seconds,
  payload: z
    .object({
      subscription: z.object({ entity: subscriptionEntity }).optional(),
      payment_link: z.object({ entity: z.object({ id: z.string().min(1) }) }).optional(),
    })
    .optional(),
});
type Envelope = z.infer<typeof envelope>;
type SubscriptionEntity = z.infer<typeof subscriptionEntity>;

const SUBSCRIPTION_STATUSES = new Set<string>([
  'created',
  'authenticated',
  'active',
  'pending',
  'halted',
  'cancelled',
  'completed',
  'expired',
]);

const fromSeconds = (value: number) => new Date(value * 1000);

function periodFor(type: string, entity: SubscriptionEntity, eventAt: Date): PeriodChange {
  const paid = type === 'subscription.activated' || type === 'subscription.charged';
  if (paid && typeof entity.current_end === 'number') {
    return { kind: 'paid', end: fromSeconds(entity.current_end) };
  }
  const ended = ['subscription.cancelled', 'subscription.completed'].includes(type);
  if (ended) return { kind: 'ended', at: fromSeconds(entity.ended_at ?? eventAt.getTime() / 1000) };
  return { kind: 'keep' };
}

function changeFor(event: Envelope): SubscriptionChange | undefined {
  const createdAt = fromSeconds(event.created_at);
  const subscription = event.payload?.subscription?.entity;
  if (event.event.startsWith('subscription.') && subscription !== undefined) {
    if (!SUBSCRIPTION_STATUSES.has(subscription.status)) return undefined;
    return {
      ref: subscription.id,
      status: subscription.status as SubscriptionStatus,
      period: periodFor(event.event, subscription, createdAt),
    };
  }
  const link = event.payload?.payment_link?.entity;
  if (event.event === 'payment_link.paid' && link !== undefined) {
    return { ref: link.id, status: 'paid', period: { kind: 'pass-paid' } };
  }
  return undefined;
}

/** Verifies and parses a Razorpay webhook. Unknown event types come back without a change. */
export function parseRazorpayWebhook(
  rawBody: Buffer,
  headers: WebhookHeaders,
  secret: string,
): BillingEvent {
  verify(rawBody, header(headers, 'x-razorpay-signature'), secret);
  const id = header(headers, 'x-razorpay-event-id');
  if (id === undefined || id.length === 0) {
    throw new WebhookSignatureError('Missing webhook event id');
  }
  let json: unknown;
  try {
    json = JSON.parse(rawBody.toString('utf8'));
  } catch {
    throw new WebhookSignatureError('Webhook body is not JSON');
  }
  return readRazorpayEvent(id, json);
}

/** Normalizes a Razorpay event body that was already verified (on arrival, or stored). */
export function readRazorpayEvent(id: string, payload: unknown): BillingEvent {
  const parsed = envelope.safeParse(payload);
  if (!parsed.success) throw new WebhookSignatureError('Unexpected webhook shape');
  return {
    id,
    type: parsed.data.event,
    createdAt: fromSeconds(parsed.data.created_at),
    payload,
    change: changeFor(parsed.data),
  };
}
