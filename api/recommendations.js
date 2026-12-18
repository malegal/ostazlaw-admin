// api/recommendations.js
import { verifyAuth } from './_auth.js';
import {
  SPECIALTY_CATALOG,
  auditLibrary,
  suggestRelatedArticles,
  suggestSpecialties,
} from '../lib/recommendation-engine.js';

const GITHUB_OWNER = process.env.GITHUB_OWNER || 'malegal';
const GITHUB_REPO = process.env.GITHUB_REPO || 'ostazlaw';
const GITHUB_BRANCH = process.env.GITHUB_BRANCH || 'main';
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const ARTICLES_PATH = 'blog/articles';

function unquoteYaml(val) {
  const trimmed = String(val ?? '').trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
  }
  return trimmed;
}

function parseListField(raw) {
  let cleaned = String(raw ?? '').trim();
  if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned
    .split(',')
    .map((item) => unquoteYaml(item))
    .filter(Boolean);
}

async function fetchLibraryArticles() {
  if (!GITHUB_TOKEN) return [];
  const url = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${ARTICLES_PATH}?ref=${GITHUB_BRANCH}`;
  const response = await fetch(url, {
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'Vercel-Admin',
    },
  });
  if (!response.ok) return [];
  const data = await response.json();
  const mdFiles = Array.isArray(data)
    ? data.filter((file) => file.type === 'file' && file.name.endsWith('.md'))
    : [];

  const parsed = await Promise.all(
    mdFiles.map(async (file) => {
      try {
        const res = await fetch(file.download_url, {
          headers: {
            Authorization: `Bearer ${GITHUB_TOKEN}`,
            'User-Agent': 'Vercel-Admin',
          },
        });
        if (!res.ok) return null;
        const raw = await res.text();
        const slug = file.name.replace(/\.md$/, '');
        const yamlMatch = raw.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/);
        const fm = yamlMatch ? yamlMatch[1] : '';
        const body = yamlMatch ? raw.replace(/^---\s*\r?\n[\s\S]*?\r?\n---/, '').trim() : raw;

        const read = (key) => {
          const m = fm.match(new RegExp(`^${key}:\\s*(.*)$`, 'im'));
          return m ? unquoteYaml(m[1]) : '';
        };
        const readList = (key) => {
          const m = fm.match(new RegExp(`^${key}:\\s*(.*)$`, 'im'));
          return m ? parseListField(m[1]) : [];
        };

        return {
          slug,
          title: read('title') || slug.replace(/-/g, ' '),
          description: read('description'),
          category: read('category') || 'general',
          seoKeyword: read('seoKeyword'),
          tags: readList('tags'),
          specialties: readList('specialties'),
          relatedSlugs: readList('relatedSlugs'),
          date: read('date'),
          content: body,
        };
      } catch (_) {
        return null;
      }
    })
  );

  return parsed.filter(Boolean);
}

export default async function handler(req, res) {
  if (!verifyAuth(req, res)) return;
  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    const body = req.body || {};
    const draft = {
      slug: String(body.slug || '__draft__').trim(),
      title: String(body.title || '').trim(),
      description: String(body.description || '').trim(),
      category: String(body.category || 'general').trim(),
      seoKeyword: String(body.seoKeyword || '').trim(),
      tags: Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : parseListField(body.tags || ''),
      content: String(body.content || '').trim(),
    };

    const allArticles = await fetchLibraryArticles();
    const specialties = suggestSpecialties(draft);
    const relatedArticles = suggestRelatedArticles(draft, allArticles);
    const libraryAudit = auditLibrary(allArticles);

    return res.status(200).json({
      specialties,
      relatedArticles,
      catalog: SPECIALTY_CATALOG.map((s) => ({ slug: s.slug, label: s.label, href: s.href })),
      libraryAudit,
    });
  } catch (error) {
    console.error('recommendations API error:', error);
    return res.status(500).json({ message: error.message || 'تعذر تشغيل محرك الاقتراح الذكي.' });
  }
}
