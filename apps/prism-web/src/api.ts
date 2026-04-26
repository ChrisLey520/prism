import type { PerformanceSummaryResponse, WebVitalsResponse } from './api/types';
const base = () => import.meta.env.VITE_PRISM_API || '/api';
const ADMIN_TOKEN_STORAGE_KEY = 'prism.adminToken';
const adminToken = () => {
  const env = import.meta.env.VITE_PRISM_ADMIN_TOKEN || '';
  if (env) return env;
  try {
    return localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
};

function adminHeaders(): HeadersInit {
  return { 'X-Admin-Token': adminToken() };
}

export async function fetchEventList(params: URLSearchParams): Promise<{
  items: Array<{
    id: string;
    eventId: string;
    receivedAt: string;
    type: string;
    platform: string;
    release: string | null;
    route: string | null;
    message: string | null;
    projectKey: string;
  }>;
  total: number;
  page: number;
  pageSize: number;
}> {
  const r = await fetch(`${base()}/v1/admin/events?${params.toString()}`, {
    headers: adminHeaders(),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{
    items: Array<{
      id: string;
      eventId: string;
      receivedAt: string;
      type: string;
      platform: string;
      release: string | null;
      route: string | null;
      message: string | null;
      projectKey: string;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }>;
}

export async function fetchEventDetail(id: string): Promise<{
  id: string;
  eventId: string;
  receivedAt: string;
  projectKey: string;
  event: unknown;
  symbolicatedStack?: { lines: string[]; notice: string | null } | null;
  breadcrumbs?: unknown;
}> {
  const r = await fetch(`${base()}/v1/admin/events/${id}`, {
    headers: adminHeaders(),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{
    id: string;
    eventId: string;
    receivedAt: string;
    projectKey: string;
    event: unknown;
    symbolicatedStack?: { lines: string[]; notice: string | null } | null;
    breadcrumbs?: unknown;
  }>;
}

export async function fetchHourlyMetrics(q: {
  projectKey: string;
  days?: number;
  type?: string;
  release?: string;
}): Promise<{
  buckets: Array<{ bucketStart: string; type: string; release: string; count: number }>;
}> {
  const p = new URLSearchParams();
  p.set('projectKey', q.projectKey);
  if (q.days != null) p.set('days', String(q.days));
  if (q.type) p.set('type', q.type);
  if (q.release !== undefined && q.release !== '') p.set('release', q.release);
  const r = await fetch(`${base()}/v1/admin/metrics/hourly?${p.toString()}`, {
    headers: adminHeaders(),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{
    buckets: Array<{ bucketStart: string; type: string; release: string; count: number }>;
  }>;
}

export async function fetchWebVitals(q: {
  projectKey: string;
  days?: number;
  release?: string;
  route?: string;
}): Promise<WebVitalsResponse> {
  const p = new URLSearchParams();
  p.set('projectKey', q.projectKey);
  if (q.days != null) p.set('days', String(q.days));
  if (q.release !== undefined && q.release !== '') p.set('release', q.release);
  if (q.route !== undefined && q.route !== '') p.set('route', q.route);
  const r = await fetch(`${base()}/v1/admin/metrics/web-vitals?${p.toString()}`, {
    headers: adminHeaders(),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<WebVitalsResponse>;
}

export type ProjectListItem = {
  id: string;
  projectKey: string;
  /** 脱敏片段，仅用于列表识别；完整密钥仅在创建/轮换接口返回一次 */
  ingestTokenPreview: string;
  createdAt: string;
};

export async function fetchProjects(): Promise<{ items: ProjectListItem[] }> {
  const r = await fetch(`${base()}/v1/admin/projects`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{ items: ProjectListItem[] }>;
}

export async function createProject(projectKey: string): Promise<{ id: string; projectKey: string; ingestToken: string }> {
  const r = await fetch(`${base()}/v1/admin/projects`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectKey }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{ id: string; projectKey: string; ingestToken: string }>;
}

export async function rotateProjectToken(id: string): Promise<{ id: string; projectKey: string; ingestToken: string }> {
  const r = await fetch(`${base()}/v1/admin/projects/${id}/rotate-token`, {
    method: 'POST',
    headers: adminHeaders(),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{ id: string; projectKey: string; ingestToken: string }>;
}

export async function fetchAlertRules(projectKey?: string): Promise<
  Array<{
    id: string;
    name: string;
    eventType: string;
    windowMinutes: number;
    threshold: number;
    silenceMinutes: number;
    enabled: boolean;
    project: { projectKey: string };
    targets: Array<{ id: string; channel: string; webhookUrl: string }>;
  }>
> {
  const p = projectKey ? `?projectKey=${encodeURIComponent(projectKey)}` : '';
  const r = await fetch(`${base()}/v1/admin/alert-rules${p}`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<
    Array<{
      id: string;
      name: string;
      eventType: string;
      windowMinutes: number;
      threshold: number;
      silenceMinutes: number;
      enabled: boolean;
      project: { projectKey: string };
      targets: Array<{ id: string; channel: string; webhookUrl: string }>;
    }>
  >;
}

export async function createAlertRule(body: {
  projectKey: string;
  name: string;
  eventType: string;
  windowMinutes: number;
  threshold: number;
  silenceMinutes: number;
  targets: Array<{ channel: 'wecom' | 'feishu' | 'webhook'; webhookUrl: string }>;
}): Promise<unknown> {
  const r = await fetch(`${base()}/v1/admin/alert-rules`, {
    method: 'POST',
    headers: { ...adminHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

export async function fetchIssues(q: {
  projectKey?: string;
  status?: string;
  q?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  items: Array<{
    id: string;
    projectKey: string;
    fingerprint: string;
    title: string;
    status: string;
    firstSeenAt: string;
    lastSeenAt: string;
    totalCount: number;
    lastEventId: string | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
}> {
  const p = new URLSearchParams();
  if (q.projectKey) p.set('projectKey', q.projectKey);
  if (q.status) p.set('status', q.status);
  if (q.q) p.set('q', q.q);
  if (q.page != null) p.set('page', String(q.page));
  if (q.pageSize != null) p.set('pageSize', String(q.pageSize));
  const r = await fetch(`${base()}/v1/admin/issues?${p.toString()}`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{
    items: Array<{
      id: string;
      projectKey: string;
      fingerprint: string;
      title: string;
      status: string;
      firstSeenAt: string;
      lastSeenAt: string;
      totalCount: number;
      lastEventId: string | null;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }>;
}

export async function fetchIssueDetail(id: string): Promise<{
  id: string;
  projectKey: string;
  fingerprint: string;
  title: string;
  status: string;
  firstSeenAt: string;
  lastSeenAt: string;
  totalCount: number;
  lastEventId: string | null;
  sampleEvent: null | {
    id: string;
    receivedAt: string;
    release: string | null;
    route: string | null;
    platform: string;
    message: string | null;
    event: unknown;
  };
}> {
  const r = await fetch(`${base()}/v1/admin/issues/${id}`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{
    id: string;
    projectKey: string;
    fingerprint: string;
    title: string;
    status: string;
    firstSeenAt: string;
    lastSeenAt: string;
    totalCount: number;
    lastEventId: string | null;
    sampleEvent: null | {
      id: string;
      receivedAt: string;
      release: string | null;
      route: string | null;
      platform: string;
      message: string | null;
      event: unknown;
    };
  }>;
}

export async function fetchReleaseDaily(q: {
  projectKey: string;
  days?: number;
  release?: string;
  env?: string;
}): Promise<{
  from: string;
  to: string;
  series: Array<{
    day: string;
    release: string;
    env: string;
    totalSessions: number;
    errorSessions: number;
    errorSessionRate: number;
  }>;
}> {
  const p = new URLSearchParams();
  p.set('projectKey', q.projectKey);
  if (q.days != null) p.set('days', String(q.days));
  if (q.release !== undefined && q.release !== '') p.set('release', q.release);
  if (q.env !== undefined && q.env !== '') p.set('env', q.env);
  const r = await fetch(`${base()}/v1/admin/releases?${p.toString()}`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{
    from: string;
    to: string;
    series: Array<{
      day: string;
      release: string;
      env: string;
      totalSessions: number;
      errorSessions: number;
      errorSessionRate: number;
    }>;
  }>;
}

export async function fetchSessions(q: {
  projectKey: string;
  days?: number;
  release?: string;
  env?: string;
  page?: number;
  pageSize?: number;
}): Promise<{
  items: Array<{
    id: string;
    projectKey: string;
    sessionId: string;
    firstSeenAt: string;
    lastSeenAt: string;
    release: string | null;
    env: string | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
}> {
  const p = new URLSearchParams();
  p.set('projectKey', q.projectKey);
  if (q.days != null) p.set('days', String(q.days));
  if (q.release !== undefined && q.release !== '') p.set('release', q.release);
  if (q.env !== undefined && q.env !== '') p.set('env', q.env);
  if (q.page != null) p.set('page', String(q.page));
  if (q.pageSize != null) p.set('pageSize', String(q.pageSize));
  const r = await fetch(`${base()}/v1/admin/sessions?${p.toString()}`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<{
    items: Array<{
      id: string;
      projectKey: string;
      sessionId: string;
      firstSeenAt: string;
      lastSeenAt: string;
      release: string | null;
      env: string | null;
    }>;
    total: number;
    page: number;
    pageSize: number;
  }>;
}

export async function fetchPerformanceSummary(q: {
  projectKey: string;
  days?: number;
  release?: string;
  route?: string;
}): Promise<PerformanceSummaryResponse> {
  const p = new URLSearchParams();
  p.set('projectKey', q.projectKey);
  if (q.days != null) p.set('days', String(q.days));
  if (q.release !== undefined && q.release !== '') p.set('release', q.release);
  if (q.route !== undefined && q.route !== '') p.set('route', q.route);
  const r = await fetch(`${base()}/v1/admin/performance/summary?${p.toString()}`, { headers: adminHeaders() });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json() as Promise<PerformanceSummaryResponse>;
}
