// api/upload-image.js
import { verifyAuth } from './_auth.js';

const GITHUB_OWNER = process.env.GITHUB_OWNER || 'malegal';
const GITHUB_REPO = process.env.GITHUB_REPO || 'ostazlaw';
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main';
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const UPLOADS_PATH = 'public/uploads';
const MAX_BYTES = 3.5 * 1024 * 1024; // 3.5 MB

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ message: 'Method not allowed' });
    }

    if (!verifyAuth(req, res)) return;

    if (!GITHUB_TOKEN) {
        return res.status(500).json({ message: 'لم يتم إعداد متغير البيئة GITHUB_TOKEN على الخادم.' });
    }

    const { filename, base64Data } = req.body || {};
    if (!filename || !base64Data || typeof filename !== 'string' || typeof base64Data !== 'string') {
        return res.status(400).json({ message: 'اسم الملف وبيانات الصورة مطلوبان.' });
    }

    const cleanBase64 = base64Data.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (!buffer.length || buffer.length > MAX_BYTES) {
        return res.status(400).json({ message: 'حجم الصورة يتجاوز الحد المسموح (3.5 ميجابايت).' });
    }

    const extMatch = filename.toLowerCase().match(/\.(webp|jpe?g|png)$/);
    const ext = extMatch ? (extMatch[1] === 'jpeg' ? 'jpg' : extMatch[1]) : 'webp';
    const baseName = filename
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'image';

    const finalName = `${Date.now()}-${baseName}.${ext}`;
    const repoPath = `${UPLOADS_PATH}/${finalName}`;

    try {
        const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${repoPath}`;
        const response = await fetch(url, {
            method: 'PUT',
            headers: {
                'Authorization': `Bearer ${GITHUB_TOKEN}`,
                'Accept': 'application/vnd.github.v3+json',
                'Content-Type': 'application/json',
                'User-Agent': 'Vercel-Admin'
            },
            body: JSON.stringify({
                message: `Upload image ${finalName}`,
                content: cleanBase64,
                branch: GITHUB_BRANCH
            })
        });

        if (!response.ok) {
            const errData = await response.json().catch(() => ({}));
            throw new Error(`GitHub API error: ${response.status} - ${errData.message || 'Unknown'}`);
        }

        return res.status(200).json({
            success: true,
            url: `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/${GITHUB_BRANCH}/public/uploads/${finalName}`,
            filename: finalName
        });
    } catch (error) {
        console.error('❌ خطأ في رفع الصورة:', error);
        return res.status(500).json({ message: error.message || 'فشل رفع الصورة إلى GitHub.' });
    }
}
