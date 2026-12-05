// api/auth.js
import { createAuthToken, getAdminPassword, verifyPassword } from './_auth.js';

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60 * 1000;
const BLOCK_MS = 60 * 1000;
const attemptsByIp = new Map();

function getClientIp(req) {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
        return forwarded.split(',')[0].trim();
    }
    return req.headers?.['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, message: 'Method not allowed' });
    }

    const correctPassword = getAdminPassword();
    if (!correctPassword) {
        return res.status(500).json({
            success: false,
            message: 'لم يتم إعداد متغير البيئة ADMIN_PASSWORD على الخادم.'
        });
    }

    const ip = getClientIp(req);
    const now = Date.now();
    const record = attemptsByIp.get(ip) || { count: 0, firstAt: now, blockedUntil: 0 };

    if (record.blockedUntil > now) {
        const remaining = Math.ceil((record.blockedUntil - now) / 1000);
        return res.status(429).json({
            success: false,
            message: `تم تجاوز عدد المحاولات المسموح. انتظر ${remaining} ثانية.`
        });
    }

    if (now - record.firstAt > WINDOW_MS) {
        record.count = 0;
        record.firstAt = now;
        record.blockedUntil = 0;
    }

    const { password } = req.body || {};
    const isMatch = verifyPassword(password, correctPassword);

    if (isMatch) {
        attemptsByIp.delete(ip);
        const { token, expiresAt } = createAuthToken();
        return res.status(200).json({
            success: true,
            token,
            expiresAt
        });
    }

    record.count += 1;
    if (record.count >= MAX_ATTEMPTS) {
        record.blockedUntil = now + BLOCK_MS;
        attemptsByIp.set(ip, record);
        return res.status(429).json({
            success: false,
            message: 'تم حظر المحاولات مؤقتاً لمدة 60 ثانية بسبب كثرة المحاولات الخاطئة.'
        });
    }

    attemptsByIp.set(ip, record);
    return res.status(401).json({
        success: false,
        message: `كلمة المرور غير صحيحة. تبقى ${MAX_ATTEMPTS - record.count} محاولات.`
    });
}
