// api/articles.js
import { isValidSlug, verifyAuth } from './_auth.js';

const GITHUB_OWNER = process.env.GITHUB_OWNER || 'malegal';
const GITHUB_REPO = process.env.GITHUB_REPO || 'ostazlaw';
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main';
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const ARTICLES_PATH = 'blog/articles';

function escapeYamlString(val) {
    return String(val ?? '')
        .replace(/\r?\n/g, ' ')
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .trim();
}

function unquoteYaml(val) {
    const trimmed = String(val ?? '').trim();
    if (
        (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
        (trimmed.startsWith("'") && trimmed.endsWith("'"))
    ) {
        return trimmed
            .slice(1, -1)
            .replace(/\\"/g, '"')
            .replace(/\\\\/g, '\\')
            .trim();
    }
    return trimmed;
}

function parseTagsField(raw) {
    let cleaned = String(raw ?? '').trim();
    if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
        cleaned = cleaned.slice(1, -1);
    }
    return cleaned
        .split(',')
        .map(t => unquoteYaml(t))
        .filter(Boolean);
}

export default async function handler(req, res) {
    if (!verifyAuth(req, res)) return;

    if (!GITHUB_TOKEN) {
        return res.status(500).json({ message: 'لم يتم إعداد متغير البيئة GITHUB_TOKEN على الخادم.' });
    }

    const { method } = req;

    try {
        switch (method) {
            case 'GET':
                await getArticles(req, res);
                break;
            case 'POST':
                await saveArticle(req, res);
                break;
            case 'DELETE':
                await deleteArticle(req, res);
                break;
            default:
                res.status(405).json({ message: 'Method not allowed' });
        }
    } catch (error) {
        console.error('API Error:', error);
        res.status(500).json({ message: error.message || 'Internal server error' });
    }
}

async function getArticles(req, res) {
    try {
        const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${ARTICLES_PATH}?ref=${GITHUB_BRANCH}`;
        const response = await fetch(url, {
            headers: {
                'Authorization': `Bearer ${GITHUB_TOKEN}`,
                'Accept': 'application/vnd.github.v3+json',
                'User-Agent': 'Vercel-Admin'
            }
        });

        if (!response.ok) {
            if (response.status === 404) {
                return res.status(200).json({ articles: [] });
            }
            throw new Error(`GitHub API error: ${response.status}`);
        }

        const data = await response.json();
        const mdFiles = Array.isArray(data)
            ? data.filter(file => file.type === 'file' && file.name.endsWith('.md'))
            : [];

        const results = await Promise.all(
            mdFiles.map(async (file) => {
                try {
                    const slug = file.name.replace(/\.md$/, '');
                    const contentRes = await fetch(file.download_url, {
                        headers: {
                            'Authorization': `Bearer ${GITHUB_TOKEN}`,
                            'User-Agent': 'Vercel-Admin'
                        }
                    });
                    if (!contentRes.ok) return null;
                    const content = await contentRes.text();

                    let title = slug.replace(/-/g, ' ');
                    let date = '';
                    let image = '';
                    let description = '';
                    let author = 'الأستاذ / محمود عبد الحميد';
                    let seoKeyword = '';
                    let tags = [];
                    let specialties = [];
                    let relatedSlugs = [];
                    let status = 'published';
                    let category = 'general';
                    let body = content;

                    const yamlMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
                    if (yamlMatch) {
                        const frontMatter = yamlMatch[1];

                        const titleMatch = frontMatter.match(/^title:\s*(.*)$/im);
                        if (titleMatch) title = unquoteYaml(titleMatch[1]);

                        const dateMatch = frontMatter.match(/^date:\s*(.*)$/im);
                        if (dateMatch) date = unquoteYaml(dateMatch[1]);

                        const statusMatch = frontMatter.match(/^status:\s*(.*)$/im);
                        if (statusMatch) status = unquoteYaml(statusMatch[1]);

                        const categoryMatch = frontMatter.match(/^category:\s*(.*)$/im);
                        if (categoryMatch) category = unquoteYaml(categoryMatch[1]);

                        const authorMatch = frontMatter.match(/^author:\s*(.*)$/im);
                        if (authorMatch) author = unquoteYaml(authorMatch[1]);

                        const imageMatch = frontMatter.match(/^image:\s*(.*)$/im);
                        if (imageMatch) image = unquoteYaml(imageMatch[1]);

                        const descMatch = frontMatter.match(/^description:\s*(.*)$/im);
                        if (descMatch) description = unquoteYaml(descMatch[1]);

                        const seoMatch = frontMatter.match(/^seoKeyword:\s*(.*)$/im);
                        if (seoMatch) seoKeyword = unquoteYaml(seoMatch[1]);

                        const tagsMatch = frontMatter.match(/^tags:\s*(.*)$/im);
                        if (tagsMatch) tags = parseTagsField(tagsMatch[1]);

                        const specMatch = frontMatter.match(/^specialties:\s*(.*)$/im);
                        if (specMatch) specialties = parseTagsField(specMatch[1]);

                        const relMatch = frontMatter.match(/^relatedSlugs:\s*(.*)$/im);
                        if (relMatch) relatedSlugs = parseTagsField(relMatch[1]);

                        body = content.replace(/^---\s*\r?\n[\s\S]*?\r?\n---/, '').trim();
                    }

                    return {
                        slug,
                        title,
                        date,
                        image,
                        description,
                        author,
                        seoKeyword,
                        tags,
                        specialties,
                        relatedSlugs,
                        status,
                        category,
                        content: body,
                        sha: file.sha,
                        updated_at: file.sha
                    };
                } catch (fileError) {
                    console.error('❌ خطأ في قراءة الملف:', file.name, fileError);
                    return null;
                }
            })
        );

        const articles = results.filter(Boolean);
        articles.sort((a, b) => {
            if (a.date && b.date) {
                return new Date(b.date) - new Date(a.date);
            }
            return 0;
        });

        res.status(200).json({ articles });
    } catch (error) {
        console.error('❌ خطأ في getArticles:', error);
        res.status(500).json({
            message: error.message || 'Internal server error',
            articles: []
        });
    }
}

async function saveArticle(req, res) {
    const {
        slug,
        title,
        date,
        image,
        description,
        content,
        oldSlug,
        author,
        seoKeyword,
        tags,
        specialties,
        relatedSlugs,
        status,
        category
    } = req.body || {};

    if (!isValidSlug(slug) || !content || typeof content !== 'string') {
        return res.status(400).json({ message: 'المعرف (slug) والمحتوى مطلوبان وبصيغة صحيحة.' });
    }
    if (oldSlug && !isValidSlug(oldSlug)) {
        return res.status(400).json({ message: 'المعرف القديم غير صالح.' });
    }

    const finalDate = date || new Date().toISOString().split('T')[0];
    const finalAuthor = author || 'الأستاذ / محمود عبد الحميد';
    const finalTitle = title || slug.replace(/-/g, ' ');
    const finalDescription = description || '';
    const finalSeoKeyword = seoKeyword || '';
    const finalTags = Array.isArray(tags) ? tags.map(t => String(t).trim()).filter(Boolean) : [];
    const finalSpecialties = Array.isArray(specialties) ? specialties.map(s => String(s).trim()).filter(Boolean) : [];
    const finalRelatedSlugs = Array.isArray(relatedSlugs)
        ? relatedSlugs.map(s => String(s).trim()).filter(s => s && s !== slug.trim())
        : [];
    const finalStatus = status || 'published';
    const finalCategory = category || 'general';

    let frontMatter = '---\n';
    frontMatter += `title: "${escapeYamlString(finalTitle)}"\n`;
    frontMatter += `date: "${escapeYamlString(finalDate)}"\n`;
    frontMatter += `author: "${escapeYamlString(finalAuthor)}"\n`;
    frontMatter += `status: "${escapeYamlString(finalStatus)}"\n`;
    frontMatter += `category: "${escapeYamlString(finalCategory)}"\n`;
    if (finalDescription) frontMatter += `description: "${escapeYamlString(finalDescription)}"\n`;
    if (image) frontMatter += `image: "${escapeYamlString(image)}"\n`;
    if (finalSeoKeyword) frontMatter += `seoKeyword: "${escapeYamlString(finalSeoKeyword)}"\n`;
    if (finalTags.length > 0) {
        frontMatter += `tags: [${finalTags.map(t => `"${escapeYamlString(t)}"`).join(', ')}]\n`;
    }
    if (finalSpecialties.length > 0) {
        frontMatter += `specialties: [${finalSpecialties.map(s => `"${escapeYamlString(s)}"`).join(', ')}]\n`;
    }
    if (finalRelatedSlugs.length > 0) {
        frontMatter += `relatedSlugs: [${finalRelatedSlugs.map(s => `"${escapeYamlString(s)}"`).join(', ')}]\n`;
    }
    frontMatter += '---\n\n';

    const cleanContent = content.trim();
    const fileContent = frontMatter + cleanContent;

    const filename = `${slug.trim()}.md`;
    const path = `${ARTICLES_PATH}/${filename}`;

    let sha = null;
    if (oldSlug && oldSlug !== slug) {
        const oldPath = `${ARTICLES_PATH}/${oldSlug.trim()}.md`;
        try {
            const oldFile = await getFileSha(oldPath);
            if (oldFile) {
                await deleteFile(oldPath, oldFile.sha);
            }
        } catch (_) {}
    } else {
        try {
            const existing = await getFileSha(path);
            if (existing) sha = existing.sha;
        } catch (_) {}
    }

    const payload = {
        message: oldSlug && oldSlug !== slug ? `Rename article to ${slug}` : `Update article ${slug}`,
        content: Buffer.from(fileContent, 'utf8').toString('base64'),
        branch: GITHUB_BRANCH,
        sha: sha || undefined
    };

    const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
    const response = await fetch(url, {
        method: 'PUT',
        headers: {
            'Authorization': `Bearer ${GITHUB_TOKEN}`,
            'Accept': 'application/vnd.github.v3+json',
            'Content-Type': 'application/json',
            'User-Agent': 'Vercel-Admin'
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(`GitHub API error: ${response.status} - ${errData.message || 'Unknown'}`);
    }

    res.status(200).json({ success: true, slug: slug.trim() });
}

async function deleteArticle(req, res) {
    const { slug } = req.body || {};
    if (!isValidSlug(slug)) {
        return res.status(400).json({ message: 'Slug is required and must be valid' });
    }

    const path = `${ARTICLES_PATH}/${slug.trim()}.md`;
    const file = await getFileSha(path);
    if (!file) {
        return res.status(404).json({ message: 'Article not found' });
    }

    const payload = {
        message: `Delete article ${slug}`,
        branch: GITHUB_BRANCH,
        sha: file.sha
    };

    const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
    const response = await fetch(url, {
        method: 'DELETE',
        headers: {
            'Authorization': `Bearer ${GITHUB_TOKEN}`,
            'Accept': 'application/vnd.github.v3+json',
            'Content-Type': 'application/json',
            'User-Agent': 'Vercel-Admin'
        },
        body: JSON.stringify(payload)
    });

    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(`GitHub API error: ${response.status} - ${errData.message || 'Unknown'}`);
    }

    res.status(200).json({ success: true });
}

async function getFileSha(path) {
    const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}?ref=${GITHUB_BRANCH}`;
    const response = await fetch(url, {
        headers: {
            'Authorization': `Bearer ${GITHUB_TOKEN}`,
            'Accept': 'application/vnd.github.v3+json',
            'User-Agent': 'Vercel-Admin'
        }
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`GitHub API error: ${response.status}`);
    const data = await response.json();
    return { sha: data.sha };
}

async function deleteFile(path, sha) {
    const payload = {
        message: `Delete file ${path}`,
        branch: GITHUB_BRANCH,
        sha
    };
    const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${path}`;
    const response = await fetch(url, {
        method: 'DELETE',
        headers: {
            'Authorization': `Bearer ${GITHUB_TOKEN}`,
            'Accept': 'application/vnd.github.v3+json',
            'Content-Type': 'application/json',
            'User-Agent': 'Vercel-Admin'
        },
        body: JSON.stringify(payload)
    });
    if (!response.ok) throw new Error(`GitHub API error: ${response.status}`);
    return await response.json();
}
