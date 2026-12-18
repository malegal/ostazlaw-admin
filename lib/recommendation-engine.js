// lib/recommendation-engine.js
// محرك اقتراح الروابط الذكي (بدون أي مكتبات خارجية) — يدعم العربية والتطبيع وTF-IDF.

export const SPECIALTY_CATALOG = [
  {
    slug: 'real-estate',
    label: 'العقارات والملكية والتسجيل',
    href: '/specialties/real-estate',
    categories: ['real-estate', 'property', 'عقارات'],
    phrases: [
      'الشهر العقاري',
      'تسجيل شقة',
      'تسجيل عقار',
      'تسجيل العقارات',
      'صحة ونفاذ',
      'صحة توقيع',
      'سند الملكية',
      'عقد بيع ابتدائي',
      'نقل الملكية',
      'استشارات عقارية',
    ],
    keywords: [
      'عقار', 'عقارات', 'عقاري', 'شقة', 'شقق', 'ملكية', 'تملك',
      'بيع', 'شراء', 'أرض', 'إيجار', 'تسجيل', 'تمليك', 'مشهر', 'مساحي',
      'قسمة', 'شيوع', 'مال شائع', 'رهن', 'حيازة',
    ],
  },
  {
    slug: 'contracts-civil',
    label: 'العقود والمنازعات المدنية',
    href: '/specialties/contracts-civil',
    categories: ['civil', 'contracts', 'عقود', 'مدني'],
    phrases: [
      'القانون المدني',
      'الصياغة القانونية',
      'إدارة العلاقة القانونية',
      'مراجعة العقود',
      'إخلال بالعقد',
      'فسخ العقد',
      'مسؤولية مدنية',
      'شروط العقد',
    ],
    keywords: [
      'عقد', 'عقود', 'تعاقد', 'تعاقدية', 'مدني', 'مدنية', 'تعويض',
      'التزام', 'التزامات', 'إخلال', 'اتفاق', 'بنود', 'بند', 'صياغة',
      'فسخ', 'شرط جزائي', 'توقيع', 'ذكية', 'إثبات', 'مسؤولية',
    ],
  },
  {
    slug: 'business-commercial',
    label: 'المعاملات التجارية والشركات',
    href: '/specialties/business-commercial',
    categories: ['business', 'commercial', 'corporate', 'شركات', 'تجاري'],
    phrases: [
      'القانون التجاري',
      'عقد شراكة',
      'تأسيس شركات',
      'إدارة المخاطر',
      'عقود تجارية',
      'عقود المقاولات',
      'عقود التوريد',
    ],
    keywords: [
      'تجاري', 'تجارية', 'شركة', 'شركات', 'شراكة', 'استثمار', 'مستثمر',
      'صفقة', 'أعمال', 'مقاولات', 'توريد', 'مؤسسة', 'تأسيس', 'مساهمة',
      'علامة تجارية', 'مخاطر', 'تحكيم',
    ],
  },
  {
    slug: 'administrative',
    label: 'القضاء الإداري والمنازعات الحكومية',
    href: '/specialties/administrative',
    categories: ['administrative', 'إداري'],
    phrases: [
      'مجلس الدولة',
      'القضاء الإداري',
      'قرار إداري',
      'منازعات حكومية',
      'إلغاء قرار',
    ],
    keywords: [
      'إداري', 'إدارية', 'حكومي', 'حكومية', 'وزارة', 'محافظة',
      'ترخيص', 'تراخيص', 'تخصيص', 'وظيفة عامة', 'تأديبي',
    ],
  },
  {
    slug: 'appeals',
    label: 'الطعون القانونية والنقض',
    href: '/specialties/appeals',
    categories: ['appeals', 'cassation', 'نقض', 'طعون'],
    phrases: [
      'محكمة النقض',
      'طعن بالنقض',
      'التماس إعادة النظر',
      'حكم نهائي',
      'الطعن على الحكم',
    ],
    keywords: [
      'طعن', 'طعون', 'نقض', 'استئناف', 'حكم', 'أحكام', 'التماس',
      'معارضة', 'إشكال', 'تنفيذ', 'دستورية',
    ],
  },
  {
    slug: 'labor',
    label: 'منازعات العمل والتأمينات',
    href: '/specialties/labor',
    categories: ['labor', 'عمل'],
    phrases: [
      'قانون العمل',
      'عقد عمل',
      'فصل تعسفي',
      'تأمينات اجتماعية',
      'مكافأة نهاية الخدمة',
    ],
    keywords: [
      'عمل', 'عامل', 'عمال', 'موظف', 'فصل', 'أجر', 'تأمينات',
      'معاش', 'إجازة', 'مستحقات',
    ],
  },
];

const ARABIC_STOP_WORDS = new Set([
  'في', 'من', 'الى', 'عن', 'على', 'هذا', 'هذه', 'ذلك', 'تلك', 'الذي', 'التي',
  'كيف', 'متى', 'لماذا', 'قبل', 'بعد', 'بين', 'مع', 'دون', 'حتى', 'او', 'ثم',
  'كما', 'ان', 'كان', 'قد', 'لا', 'ما', 'هو', 'هي', 'هم', 'كل', 'بعض', 'عند',
  'خلال', 'مصر', 'مقال', 'دليل', 'اهم', 'بينما', 'وفق', 'خارج', 'داخل', 'اكثر',
  'اقل', 'التى', 'فى', 'عليها', 'فيه', 'فيها', 'منها', 'منه', 'لها', 'له', 'انه',
  'انها', 'غير', 'فقط', 'مثل', 'ايضا', 'لكن', 'بل', 'اذ', 'اذا', 'حيث', 'الامر',
  'المقال', 'موضوع', 'الاستاذ', 'محمود', 'عبد', 'الحميد', 'جاد', 'الرب', 'المحامي',
  'بالنقض', 'بالمصري', 'المصري', 'القانون', 'قانون', 'قانونية', 'قانوني', 'القانونية',
  'اسوان', 'مكتب', 'علي', 'الي', 'حتي', 'متي', 'اخري', 'لدي', 'لديه', 'اليه', 'عليه', 'بينه', 'منهم', 'منك',
]);

export function normalizeArabic(value = '') {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[ـ]/g, '')
    .replace(/[،؛؟!:."'`()[\]{}<>/\\|_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function lightStem(word) {
  let w = word;
  const prefixes = ['وبال', 'فبال', 'وكال', 'وال', 'فال', 'بال', 'كال', 'لل', 'ال'];
  for (const p of prefixes) {
    if (w.startsWith(p) && w.length - p.length >= 3) {
      w = w.slice(p.length);
      break;
    }
  }
  return w;
}

export function tokenize(value = '') {
  const norm = normalizeArabic(value);
  if (!norm) return [];
  const raw = norm.split(' ');
  const out = [];
  for (const token of raw) {
    if (token.length < 3) continue;
    if (ARABIC_STOP_WORDS.has(token)) continue;
    const stemmed = lightStem(token);
    if (stemmed.length < 3) continue;
    if (ARABIC_STOP_WORDS.has(stemmed)) continue;
    out.push(stemmed);
  }
  return out;
}

function stripMarkdown(md = '') {
  return String(md ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_`~]+/g, ' ');
}

function extractArticleText(article) {
  const tags = Array.isArray(article.tags) ? article.tags.join(' ') : String(article.tags || '');
  const body = stripMarkdown(article.content || '').slice(0, 4000);
  return {
    title: article.title || '',
    description: article.description || '',
    seoKeyword: article.seoKeyword || '',
    tags,
    category: article.category || '',
    slug: article.slug || '',
    body,
    full: `${article.title || ''} ${article.seoKeyword || ''} ${tags} ${article.description || ''} ${article.slug || ''} ${body}`,
  };
}

export function suggestSpecialties(article) {
  const text = extractArticleText(article);
  const normTitle = normalizeArabic(text.title);
  const normSeo = normalizeArabic(`${text.seoKeyword} ${text.tags}`);
  const normDesc = normalizeArabic(`${text.description} ${text.slug}`);
  const normBody = normalizeArabic(text.body.slice(0, 1800));
  const normCategory = normalizeArabic(text.category);

  const titleTokens = new Set(tokenize(text.title));
  const seoTokens = new Set(tokenize(`${text.seoKeyword} ${text.tags}`));
  const descTokens = new Set(tokenize(`${text.description} ${text.slug}`));
  const bodyTokens = new Set(tokenize(text.body.slice(0, 1800)));

  const scored = SPECIALTY_CATALOG.map((spec) => {
    let score = 0;
    const reasons = [];

    for (const phrase of spec.phrases) {
      const np = normalizeArabic(phrase);
      if (normTitle.includes(np)) {
        score += 10;
        reasons.push(phrase);
      } else if (normSeo.includes(np)) {
        score += 8;
        reasons.push(phrase);
      } else if (normDesc.includes(np)) {
        score += 6;
        reasons.push(phrase);
      } else if (normBody.includes(np)) {
        score += 4;
        reasons.push(phrase);
      }
    }

    for (const kw of spec.keywords) {
      const st = lightStem(normalizeArabic(kw));
      if (!st) continue;
      if (titleTokens.has(st)) {
        score += 5;
        reasons.push(kw);
      } else if (seoTokens.has(st)) {
        score += 4;
        reasons.push(kw);
      } else if (descTokens.has(st)) {
        score += 3;
        reasons.push(kw);
      } else if (bodyTokens.has(st)) {
        score += 1;
      }
    }

    // لا نعتمد على تصنيف عام وحده مثل civil إلا إذا دعمه النص أو العنوان.
    if (score > 0 && spec.categories.some((c) => normalizeArabic(c) === normCategory)) {
      score += 2;
    }

    const uniqueReasons = [...new Set(reasons)].slice(0, 5);
    return {
      slug: spec.slug,
      label: spec.label,
      href: spec.href,
      score,
      reasons: uniqueReasons,
    };
  });

  const sorted = scored.sort((a, b) => b.score - a.score);
  const topScore = sorted[0]?.score || 0;
  if (topScore < 5) return [];

  const filtered = sorted.filter((item, idx) => {
    if (idx === 0) return item.score >= 5;
    // استبعاد أي تخصص ثانٍ ضعيف الصلة حتى لا يُحشى تخصص غير مرتبط.
    return item.score >= Math.max(8, topScore * 0.55);
  });

  return filtered.slice(0, 2).map((item) => ({
    ...item,
    confidence: Math.min(99, Math.round((item.score / Math.max(topScore, 15)) * 100)),
  }));
}

function buildTfVector(tokens) {
  const counts = new Map();
  for (const t of tokens) {
    counts.set(t, (counts.get(t) || 0) + 1);
  }
  return counts;
}

export function suggestRelatedArticles(targetArticle, allArticles) {
  const others = (allArticles || []).filter((a) => a.slug !== targetArticle.slug);
  if (others.length === 0) return [];

  const corpus = [targetArticle, ...others];
  const docTokens = corpus.map((a) => {
    const t = extractArticleText(a);
    // وزن أعلى للعنوان والوسوم والوصف مقارنة بجسم المقال.
    return [
      ...tokenize(t.title),
      ...tokenize(t.title),
      ...tokenize(t.title),
      ...tokenize(t.seoKeyword),
      ...tokenize(t.seoKeyword),
      ...tokenize(t.tags),
      ...tokenize(t.tags),
      ...tokenize(t.description),
      ...tokenize(t.description),
      ...tokenize(t.body.slice(0, 1200)),
    ];
  });

  const df = new Map();
  for (const tokens of docTokens) {
    const uniq = new Set(tokens);
    for (const term of uniq) {
      df.set(term, (df.get(term) || 0) + 1);
    }
  }

  const N = corpus.length;
  const toTfIdf = (tokens) => {
    const tf = buildTfVector(tokens);
    const vec = new Map();
    let normSq = 0;
    for (const [term, count] of tf.entries()) {
      const idf = Math.log((N + 1) / ((df.get(term) || 1) + 1)) + 1;
      const w = (1 + Math.log(count)) * idf;
      vec.set(term, w);
      normSq += w * w;
    }
    return { vec, norm: Math.sqrt(normSq) || 1 };
  };

  const targetVec = toTfIdf(docTokens[0]);
  const targetTags = new Set(
    (Array.isArray(targetArticle.tags) ? targetArticle.tags : []).map((t) => normalizeArabic(t))
  );
  const targetCat = normalizeArabic(targetArticle.category || '');
  const targetSpecs = new Set(suggestSpecialties(targetArticle).map((s) => s.slug));

  const results = others.map((candidate, idx) => {
    const candVec = toTfIdf(docTokens[idx + 1]);
    let dot = 0;
    const sharedWeighted = [];

    for (const [term, w] of targetVec.vec.entries()) {
      const cw = candVec.vec.get(term);
      if (cw) {
        const prod = w * cw;
        dot += prod;
        sharedWeighted.push([term, prod]);
      }
    }

    const cosine = dot / (targetVec.norm * candVec.norm);
    const reasons = [];

    // تشابه الوسوم والتخصصات
    const candTags = Array.isArray(candidate.tags) ? candidate.tags : [];
    let tagBonus = 0;
    for (const tag of candTags) {
      if (targetTags.has(normalizeArabic(tag))) {
        tagBonus += 0.14;
        reasons.push(`وسم: ${tag}`);
      }
    }

    const candCat = normalizeArabic(candidate.category || '');
    const catBonus = targetCat && candCat && targetCat !== 'general' && targetCat === candCat ? 0.08 : 0;

    const candSpecs = suggestSpecialties(candidate).map((s) => s.slug);
    const sharedSpecs = candSpecs.filter((s) => targetSpecs.has(s));
    const specBonus = sharedSpecs.length > 0 ? 0.16 : 0;
    if (sharedSpecs.length > 0) {
      const specObj = SPECIALTY_CATALOG.find((s) => s.slug === sharedSpecs[0]);
      if (specObj) reasons.push(`نفس التخصص: ${specObj.label}`);
    }

    sharedWeighted.sort((a, b) => b[1] - a[1]);
    for (const [term] of sharedWeighted.slice(0, 4)) {
      if (!reasons.includes(term)) reasons.push(term);
    }

    const score = cosine + Math.min(0.35, tagBonus) + catBonus + specBonus;
    const confidence = Math.min(99, Math.round(score * 100));

    return {
      slug: candidate.slug,
      title: candidate.title || candidate.slug,
      description: candidate.description || '',
      score: Number(score.toFixed(3)),
      confidence,
      recommended: score >= 0.30,
      reasons: reasons.slice(0, 5),
    };
  });

  return results.sort((a, b) => b.score - a.score).slice(0, 5);
}

export function auditLibrary(allArticles) {
  const articles = allArticles || [];
  const inboundCount = new Map(articles.map((a) => [a.slug, 0]));

  for (const a of articles) {
    const manual = Array.isArray(a.relatedSlugs) ? a.relatedSlugs : [];
    for (const target of manual) {
      if (inboundCount.has(target)) {
        inboundCount.set(target, inboundCount.get(target) + 1);
      }
    }
  }

  const orphans = articles
    .filter((a) => (inboundCount.get(a.slug) || 0) === 0)
    .map((a) => ({ slug: a.slug, title: a.title || a.slug }));

  const missingManualLinks = articles
    .filter((a) => (!Array.isArray(a.specialties) || a.specialties.length === 0))
    .map((a) => ({ slug: a.slug, title: a.title || a.slug }));

  return {
    totalArticles: articles.length,
    orphanCount: orphans.length,
    orphans: orphans.slice(0, 5),
    unassignedSpecialtiesCount: missingManualLinks.length,
  };
}
