// api/analytics.js
// مركز التحليلات الموحّد (خصوصية كاملة + بدون أي مكتبات خارجية):
// يجمع Vercel Web Analytics + Google Search Console + Google Analytics 4 في واجهة واحدة.
import crypto from 'node:crypto';
import { verifyAuth } from './_auth.js';

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function formatDate(d) {
  return d.toISOString().slice(0, 10);
}

function getDateRange(daysInput) {
  const days = [7, 14, 28].includes(Number(daysInput)) ? Number(daysInput) : 28;
  const end = new Date();
  const start = new Date(end.getTime() - (days - 1) * 86400000);
  return {
    days,
    startDate: formatDate(start),
    endDate: formatDate(end),
    fromIso: start.toISOString(),
    toIso: end.toISOString(),
  };
}

async function getGoogleAccessToken(serviceAccountJson, scopes) {
  const creds = typeof serviceAccountJson === 'string'
    ? JSON.parse(serviceAccountJson)
    : serviceAccountJson;

  if (!creds?.client_email || !creds?.private_key) {
    throw new Error('بيانات حساب الخدمة (Google Service Account) غير مكتملة.');
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: creds.client_email,
      scope: scopes.join(' '),
      aud: 'https://oauth2.googleapis.com/token',
      exp: now + 3600,
      iat: now,
    })
  );

  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  signer.end();
  const signature = signer
    .sign(creds.private_key, 'base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');

  const assertion = `${header}.${claim}.${signature}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || 'تعذر الحصول على رمز دخول Google API.');
  }
  return data.access_token;
}

async function fetchVercelAnalytics(range) {
  const token = process.env.VERCEL_ANALYTICS_TOKEN || process.env.VERCEL_TOKEN;
  const projectId = process.env.VERCEL_PROJECT_ID;
  const teamId = process.env.VERCEL_TEAM_ID;

  if (!token || !projectId) {
    return {
      configured: false,
      requiredEnv: ['VERCEL_ANALYTICS_TOKEN', 'VERCEL_PROJECT_ID'],
      optionalEnv: ['VERCEL_TEAM_ID'],
    };
  }

  const qs = (extra = {}) => {
    const p = new URLSearchParams({
      projectId,
      environment: 'production',
      from: range.fromIso,
      to: range.toIso,
      ...extra,
    });
    if (teamId) p.set('teamId', teamId);
    return p.toString();
  };

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };

  const base = 'https://vercel.com/api/web-analytics';
  const [overviewRes, pagesRes, countriesRes, referrersRes, devicesRes] = await Promise.all([
    fetch(`${base}/overview?${qs()}`, { headers }),
    fetch(`${base}/stats?${qs({ type: 'path', limit: '10' })}`, { headers }),
    fetch(`${base}/stats?${qs({ type: 'country', limit: '8' })}`, { headers }),
    fetch(`${base}/stats?${qs({ type: 'referrer_hostname', limit: '8' })}`, { headers }),
    fetch(`${base}/stats?${qs({ type: 'device_type', limit: '5' })}`, { headers }),
  ]);

  if (!overviewRes.ok) {
    const altRes = await fetch(`https://api.vercel.com/v1/web-analytics/overview?${qs()}`, { headers });
    if (!altRes.ok) {
      const errText = await overviewRes.text().catch(() => '');
      throw new Error(`Vercel Analytics API (${overviewRes.status}): ${errText.slice(0, 180) || 'تحقق من صلاحيات الرمز ومعرّف المشروع'}`);
    }
    const altData = await altRes.json().catch(() => ({}));
    return {
      configured: true,
      overview: {
        visitors: Number(altData.visitors ?? altData.devices ?? 0),
        pageviews: Number(altData.pageViews ?? altData.pageviews ?? 0),
        bounceRate: Number(altData.bounceRate ?? 0),
      },
      pages: [],
      countries: [],
      referrers: [],
      devices: [],
    };
  }

  const parseList = async (res) => {
    if (!res.ok) return [];
    const j = await res.json().catch(() => ({}));
    const list = Array.isArray(j.data) ? j.data : (Array.isArray(j) ? j : []);
    return list.map((row) => ({
      key: String(row.key ?? row.path ?? row.country ?? row.name ?? 'غير محدد'),
      visitors: Number(row.devices ?? row.visitors ?? 0),
      total: Number(row.total ?? row.pageViews ?? row.pageviews ?? 0),
    }));
  };

  const ov = await overviewRes.json().catch(() => ({}));
  return {
    configured: true,
    overview: {
      visitors: Number(ov.devices ?? ov.visitors ?? 0),
      pageviews: Number(ov.total ?? ov.pageViews ?? ov.pageviews ?? 0),
      bounceRate: Number(ov.bounceRate ?? 0),
    },
    pages: await parseList(pagesRes),
    countries: await parseList(countriesRes),
    referrers: await parseList(referrersRes),
    devices: await parseList(devicesRes),
  };
}

async function fetchSearchConsole(range) {
  const saJson = process.env.GSC_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const siteUrl = process.env.GSC_SITE_URL || 'https://jadelrablaw.vercel.app/';

  if (!saJson) {
    return {
      configured: false,
      requiredEnv: ['GSC_SERVICE_ACCOUNT_JSON'],
      optionalEnv: ['GSC_SITE_URL'],
    };
  }

  const token = await getGoogleAccessToken(saJson, [
    'https://www.googleapis.com/auth/webmasters.readonly',
  ]);

  const encodedSite = encodeURIComponent(siteUrl);
  const endpoint = `https://searchconsole.googleapis.com/webmasters/v3/sites/${encodedSite}/searchAnalytics/query`;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const [totalsRes, queriesRes, pagesRes] = await Promise.all([
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        startDate: range.startDate,
        endDate: range.endDate,
        type: 'web',
      }),
    }),
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        startDate: range.startDate,
        endDate: range.endDate,
        dimensions: ['query'],
        rowLimit: 10,
      }),
    }),
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        startDate: range.startDate,
        endDate: range.endDate,
        dimensions: ['page'],
        rowLimit: 10,
      }),
    }),
  ]);

  if (!totalsRes.ok) {
    const err = await totalsRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Search Console HTTP ${totalsRes.status}`);
  }

  const totalsJson = await totalsRes.json().catch(() => ({}));
  const row0 = totalsJson.rows?.[0] || {};
  const queriesJson = queriesRes.ok ? await queriesRes.json().catch(() => ({})) : {};
  const pagesJson = pagesRes.ok ? await pagesRes.json().catch(() => ({})) : {};

  return {
    configured: true,
    siteUrl,
    overview: {
      clicks: Number(row0.clicks || 0),
      impressions: Number(row0.impressions || 0),
      ctr: Number(((row0.ctr || 0) * 100).toFixed(1)),
      position: Number((row0.position || 0).toFixed(1)),
    },
    queries: (queriesJson.rows || []).map((r) => ({
      query: r.keys?.[0] || '',
      clicks: Number(r.clicks || 0),
      impressions: Number(r.impressions || 0),
      ctr: Number(((r.ctr || 0) * 100).toFixed(1)),
      position: Number((r.position || 0).toFixed(1)),
    })),
    pages: (pagesJson.rows || []).map((r) => ({
      page: (r.keys?.[0] || '').replace(/^https?:\/\/[^/]+/, '') || '/',
      clicks: Number(r.clicks || 0),
      impressions: Number(r.impressions || 0),
      position: Number((r.position || 0).toFixed(1)),
    })),
  };
}

async function fetchGA4(range) {
  const saJson = process.env.GA4_SERVICE_ACCOUNT_JSON || process.env.GSC_SERVICE_ACCOUNT_JSON || process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  const propertyId = process.env.GA4_PROPERTY_ID;

  if (!saJson || !propertyId) {
    return {
      configured: false,
      requiredEnv: ['GA4_PROPERTY_ID', 'GOOGLE_SERVICE_ACCOUNT_JSON'],
    };
  }

  const token = await getGoogleAccessToken(saJson, [
    'https://www.googleapis.com/auth/analytics.readonly',
  ]);

  const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`;
  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };

  const [ovRes, eventsRes, sourcesRes] = await Promise.all([
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dateRanges: [{ startDate: range.startDate, endDate: range.endDate }],
        metrics: [
          { name: 'activeUsers' },
          { name: 'sessions' },
          { name: 'screenPageViews' },
          { name: 'averageSessionDuration' },
        ],
      }),
    }),
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dateRanges: [{ startDate: range.startDate, endDate: range.endDate }],
        dimensions: [{ name: 'eventName' }],
        metrics: [{ name: 'eventCount' }],
        limit: 15,
      }),
    }),
    fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        dateRanges: [{ startDate: range.startDate, endDate: range.endDate }],
        dimensions: [{ name: 'sessionSource' }],
        metrics: [{ name: 'sessions' }],
        limit: 8,
      }),
    }),
  ]);

  if (!ovRes.ok) {
    const err = await ovRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || `GA4 Data API HTTP ${ovRes.status}`);
  }

  const ovJson = await ovRes.json().catch(() => ({}));
  const mv = ovJson.rows?.[0]?.metricValues || [];
  const evJson = eventsRes.ok ? await eventsRes.json().catch(() => ({})) : {};
  const srcJson = sourcesRes.ok ? await sourcesRes.json().catch(() => ({})) : {};

  return {
    configured: true,
    overview: {
      activeUsers: Number(mv[0]?.value || 0),
      sessions: Number(mv[1]?.value || 0),
      pageviews: Number(mv[2]?.value || 0),
      avgDurationSec: Math.round(Number(mv[3]?.value || 0)),
    },
    events: (evJson.rows || []).map((r) => ({
      name: r.dimensionValues?.[0]?.value || '',
      count: Number(r.metricValues?.[0]?.value || 0),
    })),
    sources: (srcJson.rows || []).map((r) => ({
      source: r.dimensionValues?.[0]?.value || '(direct)',
      sessions: Number(r.metricValues?.[0]?.value || 0),
    })),
  };
}

export default async function handler(req, res) {
  if (!verifyAuth(req, res)) return;
  if (req.method !== 'GET') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  const range = getDateRange(req.query?.days);

  const settle = async (fn) => {
    try {
      return await fn();
    } catch (error) {
      return { configured: true, error: error.message || 'تعذر جلب البيانات من هذا المصدر.' };
    }
  };

  const [vercel, searchConsole, ga4] = await Promise.all([
    settle(() => fetchVercelAnalytics(range)),
    settle(() => fetchSearchConsole(range)),
    settle(() => fetchGA4(range)),
  ]);

  return res.status(200).json({
    range,
    generatedAt: new Date().toISOString(),
    vercel,
    searchConsole,
    ga4,
  });
}
