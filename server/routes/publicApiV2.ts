import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { adminDb, FieldValue, isIamPermissionError } from '../firebaseAdmin.ts';
import { sha256Hex } from '../crypto.ts';
import { publicApiV2Schema } from '../validation.ts';
import { placeOrderServer, refundOrderInTx } from '../logic/ordersAndLedger.ts';
import { executeProviderCall } from '../logic/providerGateway.ts';
import { resolveEffectiveRate } from '../../src/utils/smm.ts';

export const publicApiV2Router = Router();

const apiV2Limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded (60 requests/min). Please slow down.' },
});

publicApiV2Router.use(apiV2Limiter);

publicApiV2Router.post('/', async (req, res) => {
  const parsed = publicApiV2Schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid API v2 request parameters.', details: parsed.error.flatten() });
    return;
  }

  const input = parsed.data;
  try {
    const keyHash = sha256Hex(input.key);
    const keyDoc = await adminDb.collection('apiKeys').doc(keyHash).get();
    if (!keyDoc.exists) {
      res.status(401).json({ error: 'Invalid API key.' });
      return;
    }

    const uid = String(keyDoc.data()!.uid);
    const userSnap = await adminDb.collection('users').doc(uid).get();
    if (!userSnap.exists) {
      res.status(401).json({ error: 'Account not found for API key.' });
      return;
    }
    const user = userSnap.data()!;
    if (user.status === 'Suspended') {
      res.status(403).json({ error: 'Account is suspended.' });
      return;
    }

    const settingsSnap = await adminDb.collection('settings').doc('site').get();
    const currency = String(settingsSnap.data()?.currency || 'USD');

    if (input.action === 'balance') {
      res.json({
        balance: Number(user.balance || 0).toFixed(4),
        currency,
      });
      return;
    }

    if (input.action === 'services') {
      const svcSnap = await adminDb.collection('services').where('enabled', '==', true).get();
      const customRates = (user.customRates as Record<string, number> | undefined) || {};
      const list = svcSnap.docs
        .map((d) => d.data())
        .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
        .map((s) => ({
          service: Number(s.displayId),
          name: String(s.name),
          type: String(s.serviceType || 'Default'),
          category: String(s.category),
          rate: resolveEffectiveRate(Number(s.ratePer1000), Number(s.displayId), customRates).toFixed(4),
          min: String(s.min),
          max: String(s.max),
          refill: Boolean(s.refill),
          dripfeed: Boolean(s.dripFeed),
          cancel: Boolean(s.cancel),
        }));
      res.json(list);
      return;
    }

    if (input.action === 'add') {
      if (!input.service || !input.link) {
        res.status(400).json({ error: 'Missing required fields: service and link.' });
        return;
      }
      const qty = input.quantity !== undefined ? Number(input.quantity) : 1;
      const result = await placeOrderServer({
        userId: uid,
        serviceIdOrDisplayId: input.service,
        link: input.link,
        quantity: Number.isFinite(qty) ? Math.floor(qty) : 1,
        comments: input.comments,
        runs: input.runs !== undefined ? Number(input.runs) : undefined,
        interval: input.interval !== undefined ? Number(input.interval) : undefined,
      });

      if (result.status === 'Failed') {
        res.status(502).json({ error: result.errorMessage || 'Order rejected; wallet refunded.' });
        return;
      }
      res.json({ order: result.orderNumber });
      return;
    }

    if (input.action === 'status') {
      if (input.orders) {
        const ids = input.orders
          .split(',')
          .map((x) => Number(x.trim()))
          .filter((n) => Number.isInteger(n) && n > 0)
          .slice(0, 50);
        const out: Record<string, unknown> = {};
        for (const num of ids) {
          const snap = await adminDb
            .collection('orders')
            .where('userId', '==', uid)
            .where('orderNumber', '==', num)
            .limit(1)
            .get();
          if (snap.empty) {
            out[String(num)] = { error: 'Incorrect order ID' };
          } else {
            const o = snap.docs[0].data();
            out[String(num)] = {
              charge: Number(o.charge || 0).toFixed(4),
              start_count: String(o.startCount || 0),
              status: String(o.status),
              remains: String(o.remains || 0),
              currency,
            };
          }
        }
        res.json(out);
        return;
      }

      const orderNum = Number(input.order);
      if (!Number.isInteger(orderNum) || orderNum <= 0) {
        res.status(400).json({ error: 'Invalid order ID.' });
        return;
      }
      const snap = await adminDb
        .collection('orders')
        .where('userId', '==', uid)
        .where('orderNumber', '==', orderNum)
        .limit(1)
        .get();
      if (snap.empty) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const o = snap.docs[0].data();
      res.json({
        charge: Number(o.charge || 0).toFixed(4),
        start_count: String(o.startCount || 0),
        status: String(o.status),
        remains: String(o.remains || 0),
        currency,
      });
      return;
    }

    if (input.action === 'refill') {
      const orderNum = Number(input.order);
      const snap = await adminDb
        .collection('orders')
        .where('userId', '==', uid)
        .where('orderNumber', '==', orderNum)
        .limit(1)
        .get();
      if (snap.empty) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const orderDoc = snap.docs[0];
      const o = orderDoc.data();
      if (!o.refillSupported || o.status !== 'Completed') {
        res.status(400).json({ error: 'Order is not eligible for refill.' });
        return;
      }
      const targetProvId = String(o.activeProviderId || o.providerId || '');
      const provSnap = await adminDb.collection('providers').doc(targetProvId).get();
      if (!provSnap.exists || !provSnap.data()?.apiKeyEncrypted) {
        res.status(400).json({ error: 'Fulfillment node unavailable.' });
        return;
      }
      const refillRes = await executeProviderCall({
        providerId: targetProvId,
        providerName: String(provSnap.data()!.name),
        apiUrl: String(provSnap.data()!.apiUrl),
        apiKeyEncrypted: String(provSnap.data()!.apiKeyEncrypted),
        action: 'refill',
        orderNumber: Number(o.orderNumber),
        run: (adapter) => adapter.refillOrder(String(o.providerOrderId)),
      });
      await orderDoc.ref.update({
        status: 'Processing',
        refillStatus: refillRes.refill === false ? 'Rejected' : 'Requested',
        refillId: typeof refillRes.refill === 'string' ? refillRes.refill : '',
        updatedAt: FieldValue.serverTimestamp(),
      });
      res.json({ refill: refillRes.refill });
      return;
    }

    if (input.action === 'cancel') {
      const orderNum = Number(input.order);
      const snap = await adminDb
        .collection('orders')
        .where('userId', '==', uid)
        .where('orderNumber', '==', orderNum)
        .limit(1)
        .get();
      if (snap.empty) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      const orderDoc = snap.docs[0];
      const o = orderDoc.data();
      if (
        !o.cancelSupported ||
        !['Pending', 'Pending - Awaiting Stock', 'Processing', 'In Progress'].includes(String(o.status))
      ) {
        res.status(400).json({ error: 'Order cannot be canceled.' });
        return;
      }
      const targetProvId = String(o.activeProviderId || o.providerId || '');
      if (targetProvId && o.providerDispatched) {
        const provSnap = await adminDb.collection('providers').doc(targetProvId).get();
        if (provSnap.exists && provSnap.data()?.apiKeyEncrypted) {
          await executeProviderCall({
            providerId: targetProvId,
            providerName: String(provSnap.data()!.name),
            apiUrl: String(provSnap.data()!.apiUrl),
            apiKeyEncrypted: String(provSnap.data()!.apiKeyEncrypted),
            action: 'cancel',
            orderNumber: Number(o.orderNumber),
            run: (adapter) => adapter.cancelOrder(String(o.providerOrderId)),
          }).catch(() => {});
        }
      }
      await refundOrderInTx({
        orderDocId: orderDoc.id,
        targetStatus: 'Canceled',
        reason: 'Canceled via Public API v2',
        actorEmail: String(user.email || ''),
      });
      res.json({ cancel: 1 });
    }
  } catch (err) {
    if (isIamPermissionError(err)) {
      res.status(503).json({
        error: 'Server Firebase Admin SDK credentials are not configured. Set FIREBASE_SERVICE_ACCOUNT_JSON on the server.',
      });
      return;
    }
    res.status(500).json({ error: err instanceof Error ? err.message : 'API v2 internal error' });
  }
});
