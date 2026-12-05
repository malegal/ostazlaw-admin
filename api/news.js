// api/news.js
import { isValidSlug, verifyAuth } from './_auth.js';

const GITHUB_OWNER = process.env.GITHUB_OWNER || 'malegal';
const GITHUB_REPO = process.env.GITHUB_REPO || 'ostazlaw';
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main';
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const NEWS_PATH = 'blog/news';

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
                await getNews(req, res);
                break;
            case 'POST':
                await saveNews(req, res);
                break;
            case 'DELETE':
                await deleteNews(req, res);
                break;
            default:
                res.status(405).json({ message: 'Method not allowed' });
        }
    } catch (error) {
        console.error('API Error (news):', error);
        res.status(500).json({ message: error.message || 'Internal server error' });
    }
}

async function getNews(req, res) {
    try {
        const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${NEWS_PATH}?ref=${GITHUB_BRANCH}`;
        const response = await fetch(url, {
            headers: {
                'Authorization': `Bearer ${GITHUB_TOKEN}`,
                'Accept': 'application/vnd.github.v3+json',
                'User-Agent': 'Vercel-Admin'
            }
        });

        if (!response.ok) {
            if (response.status === 404) {
                return res.status(200).json({ news: [] });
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
                    let image = '';
                    let description = '';
                    let category = 'إنجاز قضائي';
                    let icon = 'fa-newspaper';
                    let date = '';
                    let link = '';
                    let status = 'published';
                    let tags = [];
                    let body = content;

                    const yamlMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
                    if (yamlMatch) {
                        const frontMatter = yamlMatch[1];

                        const titleMatch = frontMatter.match(/^title:\s*(.*)$/im);
                        if (titleMatch) title = unquoteYaml(titleMatch[1]);

                        const imageMatch = frontMatter.match(/^image:\s*(.*)$/im);
                        if (imageMatch) image = unquoteYaml(imageMatch[1]);

                        const descMatch = frontMatter.match(/^description:\s*(.*)$/im);
                        if (descMatch) description = unquoteYaml(descMatch[1]);

                        const catMatch = frontMatter.match(/^category:\s*(.*)$/im);
                        if (catMatch) category = unquoteYaml(catMatch[1]);

                        const iconMatch = frontMatter.match(/^icon:\s*(.*)$/im);
                        if (iconMatch) icon = unquoteYaml(iconMatch[1]);

                        const dateMatch = frontMatter.match(/^date:\s*(.*)$/im);
                        if (dateMatch) date = unquoteYaml(dateMatch[1]);

                        const linkMatch = frontMatter.match(/^link:\s*(.*)$/im);
                        if (linkMatch) link = unquoteYaml(linkMatch[1]);

                        const statusMatch = frontMatter.match(/^status:\s*(.*)$/im);
                        if (statusMatch) status = unquoteYaml(statusMatch[1]);

                        const tagsMatch = frontMatter.match(/^tags:\s*(.*)$/im);
                        if (tagsMatch) tags = parseTagsField(tagsMatch[1]);

                        body = content.replace(/^---\s*\r?\n[\s\S]*?\r?\n---/, '').trim();
                    }

                    return {
                        slug,
                        title,
                        image,
                        description,
                        category,
                        icon,
                        date,
                        link,
                        status,
                        tags,
                        content: body,
                        sha: file.sha,
                        updated_at: file.sha
                    };
                } catch (fileError) {
                    console.error('❌ خطأ في قراءة ملف الخبر:', file.name, fileError);
                    return null;
                }
            })
        );

        const newsItems = results.filter(Boolean);
        newsItems.sort((a, b) => {
            if (a.date && b.date) {
                return new Date(b.date) - new Date(a.date);
            }
            return 0;
        });

        res.status(200).json({ news: newsItems });
    } catch (error) {
        console.error('❌ خطأ في getNews:', error);
        res.status(500).json({
            message: error.message || 'Internal server error',
            news: []
        });
    }
}

async function saveNews(req, res) {
    const {
        slug,
        title,
        image,
        description,
        content,
        category,
        icon,
        date,
        link,
        status,
        tags,
        oldSlug
    } = req.body || {};

    if (!isValidSlug(slug) || !content || typeof content !== 'string') {
        return res.status(400).json({ message: 'المعرف (slug) والمحتوى مطلوبان وبصيغة صحيحة.' });
    }
    if (oldSlug && !isValidSlug(oldSlug)) {
        return res.status(400).json({ message: 'المعرف القديم غير صالح.' });
    }

    const finalDate = date || new Date().toISOString().split('T')[0];
    const finalTitle = title || slug.replace(/-/g, ' ');
    const finalStatus = status || 'published';
    const finalCategory = category || 'إنجاز قضائي';
    const finalIcon = icon || 'fa-newspaper';
    const finalTags = Array.isArray(tags) ? tags.map(t => String(t).trim()).filter(Boolean) : [];

    let frontMatter = '---\n';
    frontMatter += `title: "${escapeYamlString(finalTitle)}"\n`;
    frontMatter += `date: "${escapeYamlString(finalDate)}"\n`;
    frontMatter += `status: "${escapeYamlString(finalStatus)}"\n`;
    frontMatter += `category: "${escapeYamlString(finalCategory)}"\n`;
    frontMatter += `icon: "${escapeYamlString(finalIcon)}"\n`;
    if (description) frontMatter += `description: "${escapeYamlString(description)}"\n`;
    if (image) frontMatter += `image: "${escapeYamlString(image)}"\n`;
    if (link) frontMatter += `link: "${escapeYamlString(link)}"\n`;
    if (finalTags.length > 0) {
        frontMatter += `tags: [${finalTags.map(t => `"${escapeYamlString(t)}"`).join(', ')}]\n`;
    }
    frontMatter += '---\n\n';

    const cleanContent = content.trim();
    const fileContent = frontMatter + cleanContent;

    const filename = `${slug.trim()}.md`;
    const path = `${NEWS_PATH}/${filename}`;

    let sha = null;
    if (oldSlug && oldSlug !== slug) {
        const oldPath = `${NEWS_PATH}/${oldSlug.trim()}.md`;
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
        message: oldSlug && oldSlug !== slug ? `Rename news to ${slug}` : `Update news ${slug}`,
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

async function deleteNews(req, res) {
    const { slug } = req.body || {};
    if (!isValidSlug(slug)) {
        return res.status(400).json({ message: 'Slug is required and must be valid' });
    }

    const path = `${NEWS_PATH}/${slug.trim()}.md`;
    const file = await getFileSha(path);
    if (!file) {
        return res.status(404).json({ message: 'News not found' });
    }

    const payload = {
        message: `Delete news ${slug}`,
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
