import type { PrismBreadcrumb } from './types.js';

export class BreadcrumbBuffer {
  private readonly items: PrismBreadcrumb[] = [];
  private readonly maxItems: number;
  private readonly maxDataChars: number;

  constructor(maxItems: number, maxDataChars: number) {
    this.maxItems = maxItems;
    this.maxDataChars = maxDataChars;
  }

  add(entry: Omit<PrismBreadcrumb, 't'> & { t?: string }): void {
    const t = entry.t ?? new Date().toISOString();
    let data = entry.data;
    if (data !== undefined) {
      try {
        const s = JSON.stringify(data);
        if (s.length > this.maxDataChars) {
          data = { _truncated: true, preview: s.slice(0, this.maxDataChars) };
        }
      } catch {
        data = { _unserializable: true };
      }
    }
    const row: PrismBreadcrumb = { t, category: entry.category, message: entry.message };
    if (data !== undefined) row.data = data;
    this.items.push(row);
    while (this.items.length > this.maxItems) {
      this.items.shift();
    }
  }

  snapshot(): PrismBreadcrumb[] {
    return [...this.items];
  }

  clear(): void {
    this.items.length = 0;
  }
}
