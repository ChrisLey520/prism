export type VitalName = 'CLS' | 'LCP' | 'INP' | 'FCP' | 'TTFB';

export type WebVitalsResponse = {
  from: string;
  to: string;
  series: Array<{ day: string; name: VitalName; count: number; avg: number; p75: number }>;
};

export type PerformanceSummaryResponse = {
  from: string;
  to: string;
  topRoutes: Array<{ route: string; p75Lcp: number | null; p75Inp: number | null; p75Fcp: number | null }>;
  topIssues: Array<{ fingerprint: string; title: string; lastSeenAt: string; totalCount: number }>;
  topResources: Array<{ url: string; count: number; p75DurationMs: number }>;
};

