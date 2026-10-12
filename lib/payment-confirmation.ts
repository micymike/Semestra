// Pending-payment stash + order status checks.
//
// When a user is sent to Pesapal we save the order reference locally, so that
// when they come back (web redirect, or app-foreground on mobile) we can poll
// the backend until the payment is confirmed. This is the safety net that makes
// confirmation independent of Pesapal's IPN arriving.

import { BACKEND_URL } from './api-config';
import { DataCache } from './data-cache';
import { supabase } from './supabase-client';

const PENDING_KEY = '@pending_pesapal_order';

export interface PendingPayment {
  merchantReference: string;
  orderTrackingId: string;
  planId: string;
  createdAt: string;
}

export type OrderStatus =
  | 'COMPLETED'
  | 'PENDING'
  | 'FAILED'
  | 'INVALID'
  | 'REVERSED'
  | 'UNKNOWN' // transient error — network, server, etc.
  | 'UNAUTHENTICATED';

/** An order this old is abandoned; only worth one silent check. */
export const PENDING_STALE_MS = 6 * 60 * 60 * 1000;

export async function savePendingPayment(pending: PendingPayment): Promise<void> {
  await DataCache.setCachedData(PENDING_KEY, pending);
}

export async function getPendingPayment(): Promise<PendingPayment | null> {
  const pending = await DataCache.getCachedData<PendingPayment>(PENDING_KEY);
  if (!pending?.merchantReference) return null;
  return pending;
}

export async function clearPendingPayment(): Promise<void> {
  await DataCache.setCachedData(PENDING_KEY, null);
}

export function isStale(pending: PendingPayment): boolean {
  const created = Date.parse(pending.createdAt);
  return !Number.isFinite(created) || Date.now() - created > PENDING_STALE_MS;
}

export async function checkOrderStatus(merchantReference: string): Promise<OrderStatus> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return 'UNAUTHENTICATED';

  try {
    const response = await fetch(
      `${BACKEND_URL}/payment/pesapal/order-status?merchantReference=${encodeURIComponent(merchantReference)}`,
      {
        headers: { Authorization: `Bearer ${session.access_token}` },
      },
    );

    if (response.status === 401) return 'UNAUTHENTICATED';
    if (!response.ok) return 'UNKNOWN';

    const data = await response.json().catch(() => null);
    const status = data?.status;
    if (typeof status === 'string') return status as OrderStatus;
    return 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}
