const TRUSTED_WORKER_ZONE = 'webmediia.cfd';
const INTERNAL_WORKER_IPS = new Set([
    '127.0.0.1',
    '::1',
    '2a06:98c0:3600::103',
]);

export function getRateLimitClientIp(headers: { get(name: string): string | null }): string | null {
    const raw = headers.get('cf-connecting-ip')
        || headers.get('x-real-ip')
        || headers.get('x-forwarded-for')?.split(',')[0]?.trim();
    const ip = raw?.trim();
    const workerZone = headers.get('cf-worker')?.trim().toLowerCase();

    const isTrustedWorkerCall = workerZone === TRUSTED_WORKER_ZONE
        && (!ip || INTERNAL_WORKER_IPS.has(ip));
    if (isTrustedWorkerCall) {
        return null;
    }

    return ip || 'unknown';
}
