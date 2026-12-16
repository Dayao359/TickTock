import { Router, type RequestHandler } from 'express';
import { userAuth } from './middleware/userAuth';
import { AppError } from './utils/AppError';
import { success } from './utils/response';

export interface Feature {
  enabled: boolean;
  limit: number | null;
  used: number;
  remaining: number | null;
}

export interface Entitlements {
  plan: string;
  status: 'community' | 'basic' | 'active' | 'pending' | 'expired' | 'revoked';
  validFrom: string | null;
  expiresAt: string | null;
  features: Record<string, Feature>;
}

export function baseFeatures(): Record<string, Feature> {
  return Object.fromEntries(['personal', 'offline', 'sync', 'import', 'export'].map((key) => [
    key, { enabled: true, limit: null, used: 0, remaining: null },
  ]));
}

export interface EntitlementProvider {
  read(userId: string): Promise<Entitlements>;
  // Must check eligibility and reserve one unit atomically, or throw before dispatch.
  consume(userId: string, feature: string): Promise<void>;
}

const community: EntitlementProvider = {
  async read() {
    return { plan: 'community', status: 'community', validFrom: null, expiresAt: null, features: baseFeatures() };
  },
  async consume() {
    throw new AppError(403, '此服务未提供该扩展', 'FEATURE_FORBIDDEN');
  },
};

export interface Extension {
  provider: EntitlementProvider;
  actions: ReadonlyArray<{ name: string; feature: string; handle: RequestHandler }>;
}

// Only trusted, compiled server code registers actions. No paths, fees, feature
// names or target user IDs are taken from request bodies, headers or token claims.
export function entitlementRoutes(extension?: Extension) {
  const router = Router();
  const provider = extension?.provider ?? community;
  router.get('/entitlements', userAuth, async (req, res) => {
    const state = await provider.read(req.user!.id);
    res.set('Cache-Control', 'private, no-store').json(
      success({ ...state, features: { ...state.features, ...baseFeatures() } }),
    );
  });
  const names = new Set<string>();
  for (const { name, feature, handle } of extension?.actions ?? []) {
    if (!/^[a-z][a-z0-9-]*$/.test(name) || names.has(name) || !feature || Object.hasOwn(baseFeatures(), feature)) {
      throw new Error('Invalid extension action');
    }
    names.add(name);
    router.post('/extensions/' + name, userAuth, async (req, res, next) => {
      await provider.consume(req.user!.id, feature);
      res.set('Cache-Control', 'no-store');
      next();
    }, handle);
  }
  return router;
}
