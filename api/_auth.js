// api/_auth.js
import crypto from 'crypto';

const TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

export function getAdminPassword() {
    return process.env.ADMIN_PASSWORD || '';
}

function getSigningSecret() {
    return process.env.AUTH_SECRET || process.env.ADMIN_PASSWORD || '';
}

export function verifyPassword(input, expected) {
    if (typeof input !== 'string' || typeof expected !== 'string' || !expected) {
        return false;
    }
    const inputHash = crypto.createHash('sha256').update(input).digest();
    const expectedHash = crypto.createHash('sha256').update(expected).digest();
    return crypto.timingSafeEqual(inputHash, expectedHash);
}

export function createAuthToken() {
    const secret = getSigningSecret();
    if (!secret) {
        throw new Error('AUTH_SECRET or ADMIN_PASSWORD is not configured');
    }
    const now = Date.now();
    const expiresAt = now + TOKEN_TTL_MS;
    const payload = {
        user: 'admin',
        iat: now,
        exp: expiresAt
    };
    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = crypto
        .createHmac('sha256', secret)
        .update(encodedPayload)
        .digest('base64url');

    return {
        token: `${encodedPayload}.${signature}`,
        expiresAt
    };
}

export function verifyAuthToken(token) {
    const secret = getSigningSecret();
    if (!secret || typeof token !== 'string' || !token.includes('.')) {
        return null;
    }

    const parts = token.split('.');
    if (parts.length !== 2) return null;

    const [encodedPayload, providedSig] = parts;
    if (!encodedPayload || !providedSig) return null;

    const expectedSig = crypto
        .createHmac('sha256', secret)
        .update(encodedPayload)
        .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (providedBuf.length !== expectedBuf.length) return null;
    if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

    try {
        const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
        if (!payload || typeof payload.exp !== 'number' || Date.now() > payload.exp) {
            return null;
        }
        return payload;
    } catch {
        return null;
    }
}

export function verifyAuth(req, res) {
    if (!getAdminPassword()) {
        res.status(500).json({
            success: false,
            message: 'لم يتم إعداد كلمة مرور الإدارة (ADMIN_PASSWORD) في متغيرات البيئة.'
        });
        return false;
    }

    const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
    const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
    const token = match ? match[1].trim() : '';

    const payload = verifyAuthToken(token);
    if (!payload) {
        res.status(401).json({
            success: false,
            message: 'انتهت الجلسة أو غير مصرح بالوصول. يرجى تسجيل الدخول مجدداً.'
        });
        return false;
    }

    req.adminUser = payload;
    return true;
}

export function isValidSlug(slug) {
    if (typeof slug !== 'string') return false;
    const trimmed = slug.trim();
    if (!trimmed || trimmed.length > 180) return false;
    if (trimmed.includes('..') || trimmed.includes('/') || trimmed.includes('\\')) return false;
    return true;
}
