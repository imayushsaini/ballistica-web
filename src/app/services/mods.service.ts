import { Inject, Injectable, PLATFORM_ID } from '@angular/core';
import { isPlatformServer } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, of, forkJoin } from 'rxjs';
import { catchError, map, shareReplay, switchMap, timeout } from 'rxjs/operators';

const API = 'https://mods.69420555.xyz';
const PLUGMAN_RAW_BASE =
  'https://raw.githubusercontent.com/bombsquad-community/plugin-manager';
const PLUGMAN_GITHUB_BLOB_BASE =
  'https://github.com/bombsquad-community/plugin-manager/blob/main';

const PLUGMAN_CATEGORIES = [
  { key: 'maps', label: 'Maps' },
  { key: 'minigames', label: 'Minigames' },
  { key: 'utilities', label: 'Utilities' },
] as const;

export type PlugmanCategoryKey = (typeof PLUGMAN_CATEGORIES)[number]['key'];
export type ModCategoryFilter = 'all' | PlugmanCategoryKey;

export interface PlugmanVersionInfo {
  version: string;
  apiVersion?: number;
  minEngineBuild?: number;
  commitSha: string;
  releasedOn: string;
  isoDate: string;
  displayDate: string;
  timestamp: number;
  md5sum?: string;
  rawUrl: string;
}

export interface ModsQueryResult {
  mods: any[];
  total: number;
  categoryCounts?: {
    all: number;
    maps: number;
    minigames: number;
    utilities: number;
  };
}

interface ApiBatchCacheEntry {
  pages: Map<number, any[]>;
  total: number;
  exhausted: boolean;
  lastAccessed: number;
}

const API_BATCH_SIZE = 100;
const MAX_CACHE_QUERIES = 15;

@Injectable({
  providedIn: 'root',
})
export class ModsService {
  private plugmanMods$: Observable<any[]> | null = null;
  private apiQueryCache = new Map<string, ApiBatchCacheEntry>();

  constructor(
    private http: HttpClient,
    @Inject(PLATFORM_ID) private platformId: object,
  ) {}

  getMods(size: any, page: any, key: string): Observable<any> {
    return this.http.get(`${API}/mods`, {
      params: { page: page, size: size, key: key },
    });
  }

  /**
   * Downloads a mod file either from the community API (by fileId) or directly from a raw URL (Plugman).
   */
  downloadMod(fileId: string): Observable<Blob> {
    if (fileId && (fileId.startsWith('https://') || fileId.startsWith('http://'))) {
      return this.http.get(fileId, { responseType: 'blob' });
    }
    return this.http.get(`${API}/getFile?fileId=${fileId}`, {
      responseType: 'blob',
    });
  }

  /**
   * Fetches and caches all Plugman index files (maps.json, minigames.json, utilities.json) in parallel.
   */
  getPlugmanMods(): Observable<any[]> {
    if (this.plugmanMods$) {
      return this.plugmanMods$;
    }

    const requests = PLUGMAN_CATEGORIES.map((cat) =>
      this.http
        .get<any>(`${PLUGMAN_RAW_BASE}/main/plugins/${cat.key}.json`)
        .pipe(
          map((res) => ({ category: cat, data: res, ok: true })),
          catchError((err) => {
            console.error(`Failed to fetch Plugman ${cat.key}.json:`, err);
            return of({ category: cat, data: null, ok: false });
          }),
        ),
    );

    this.plugmanMods$ = forkJoin(requests).pipe(
      map((results) => {
        const anySucceeded = results.some((r) => r.ok && r.data);
        if (!anySucceeded) {
          this.plugmanMods$ = null;
          return [];
        }

        const parsed: any[] = [];
        for (const result of results) {
          if (!result.data?.plugins) continue;
          const { key: categoryKey, label: categoryLabel } = result.category;

          for (const [pluginKey, plugin] of Object.entries<any>(result.data.plugins)) {
            const normalized = this.normalizePlugmanMod(pluginKey, plugin, categoryKey, categoryLabel);
            if (normalized) {
              parsed.push(normalized);
            }
          }
        }

        parsed.sort((a, b) => {
          if (b._sortTs !== a._sortTs) return b._sortTs - a._sortTs;
          return a.title.localeCompare(b.title);
        });

        return parsed;
      }),
      shareReplay(1),
    );

    return this.plugmanMods$;
  }

  /**
   * Queries either API-only or merged API + Plugman mods ordered by publish/last updated datetime.
   */
  queryMods(options: {
    size: number;
    page: number;
    key: string;
    includePlugman: boolean;
    category?: ModCategoryFilter;
  }): Observable<ModsQueryResult> {
    const size = Math.max(1, Number(options.size) || 12);
    const page = Math.max(0, Number(options.page) || 0);
    const key = (options.key || '').trim();
    const category = options.category || 'all';

    if (!options.includePlugman) {
      return this.getMods(size, page, key).pipe(
        map((data) => this.normalizeApiResponse(data, size, page)),
      );
    }

    return this.getPlugmanMods().pipe(
      switchMap((allPlugmanMods) => {
        const keyLower = key.toLowerCase();
        const searchMatchedPlugman = keyLower
          ? allPlugmanMods.filter((m) => m._searchText.includes(keyLower))
          : allPlugmanMods;

        const categoryCounts = {
          all: searchMatchedPlugman.length,
          maps: 0,
          minigames: 0,
          utilities: 0,
        };
        for (const m of searchMatchedPlugman) {
          if (m.categoryKey === 'maps') categoryCounts.maps++;
          else if (m.categoryKey === 'minigames') categoryCounts.minigames++;
          else if (m.categoryKey === 'utilities') categoryCounts.utilities++;
        }

        // Category-specific filter shows only Plugman mods in that category (no API requests needed)
        if (category !== 'all') {
          const filtered = searchMatchedPlugman.filter((m) => m.categoryKey === category);
          const start = page * size;
          return of({
            mods: filtered.slice(start, start + size),
            total: filtered.length,
            categoryCounts,
          });
        }

        const start = page * size;
        const targetCount = start + size;

        return this.ensureApiItemsForMerge(key, targetCount, searchMatchedPlugman).pipe(
          map(({ apiItems, apiTotal }) => {
            const merged = this.mergeSortedMods(apiItems, searchMatchedPlugman);
            const paged = merged.slice(start, start + size);
            return {
              mods: paged,
              total: apiTotal + searchMatchedPlugman.length,
              categoryCounts: {
                ...categoryCounts,
                all: apiTotal + searchMatchedPlugman.length,
              },
            };
          }),
        );
      }),
    );
  }

  /**
   * Resolves a single mod by ID, supporting both Plugman IDs ('plugman-...') and API messageIds.
   */
  getModById(modId: string): Observable<any | null> {
    if (modId && modId.startsWith('plugman-')) {
      return this.getPlugmanMods().pipe(
        map((mods) => mods.find((m) => m.messageId === modId) || null),
      );
    }

    return this.getMods(1, 0, modId).pipe(
      map((data: any) => {
        const rawMods = Array.isArray(data) ? data : data?.mods || [];
        if (!rawMods || rawMods.length === 0) return null;
        return this.normalizeApiMod(rawMods[0]);
      }),
    );
  }

  private ensureApiItemsForMerge(
    key: string,
    targetCount: number,
    plugmanMods: any[],
  ): Observable<{ apiItems: any[]; apiTotal: number }> {
    const cacheKey = key.toLowerCase();
    let entry = this.apiQueryCache.get(cacheKey);
    if (!entry) {
      entry = {
        pages: new Map<number, any[]>(),
        total: 0,
        exhausted: false,
        lastAccessed: Date.now(),
      };
      this.setApiCacheEntry(cacheKey, entry);
    } else {
      entry.lastAccessed = Date.now();
    }

    const currentItems = this.collectContiguousApiItems(entry);
    if (this.hasEnoughApiItems(currentItems, entry.exhausted, targetCount, plugmanMods)) {
      return of({ apiItems: currentItems, apiTotal: entry.total });
    }

    // Ensure page 0 is loaded first so we know apiTotal
    const firstBatch$ = entry.pages.has(0)
      ? of(entry)
      : this.fetchApiBatch(cacheKey, key, 0, entry);

    return firstBatch$.pipe(
      switchMap((updatedEntry) => {
        const itemsAfterFirst = this.collectContiguousApiItems(updatedEntry);
        if (
          this.hasEnoughApiItems(
            itemsAfterFirst,
            updatedEntry.exhausted,
            targetCount,
            plugmanMods,
          )
        ) {
          return of({ apiItems: itemsAfterFirst, apiTotal: updatedEntry.total });
        }

        const maxPossibleItems = updatedEntry.total > 0
          ? Math.min(targetCount, updatedEntry.total)
          : targetCount;
        const maxNeededPage = Math.max(0, Math.ceil(maxPossibleItems / API_BATCH_SIZE) - 1);

        const missingPageRequests: Observable<ApiBatchCacheEntry>[] = [];
        for (let p = 1; p <= maxNeededPage; p++) {
          if (!updatedEntry.pages.has(p)) {
            missingPageRequests.push(this.fetchApiBatch(cacheKey, key, p, updatedEntry));
          }
        }

        if (missingPageRequests.length === 0) {
          return of({ apiItems: itemsAfterFirst, apiTotal: updatedEntry.total });
        }

        return forkJoin(missingPageRequests).pipe(
          map(() => {
            const finalItems = this.collectContiguousApiItems(updatedEntry);
            return { apiItems: finalItems, apiTotal: updatedEntry.total };
          }),
        );
      }),
    );
  }

  private fetchApiBatch(
    cacheKey: string,
    rawKey: string,
    page: number,
    entry: ApiBatchCacheEntry,
  ): Observable<ApiBatchCacheEntry> {
    const req$ = isPlatformServer(this.platformId)
      ? this.getMods(API_BATCH_SIZE, page, rawKey).pipe(timeout(15000))
      : this.getMods(API_BATCH_SIZE, page, rawKey);

    return req$.pipe(
      map((data: any) => {
        const rawMods = Array.isArray(data) ? data : data?.mods || [];
        const normalized = rawMods.map((m: any) => this.normalizeApiMod(m));
        entry.pages.set(page, normalized);

        const reportedTotal = Array.isArray(data)
          ? page * API_BATCH_SIZE + normalized.length
          : typeof data?.total === 'number'
            ? data.total
            : data?.pagination?.total ?? normalized.length;

        entry.total = Math.max(entry.total, reportedTotal);
        if (normalized.length < API_BATCH_SIZE) {
          entry.exhausted = true;
          // If API returned fewer than batch size on this page, exact total is known
          entry.total = Math.max(entry.total, page * API_BATCH_SIZE + normalized.length);
        } else if (entry.total > 0 && (page + 1) * API_BATCH_SIZE >= entry.total) {
          entry.exhausted = true;
        }

        this.setApiCacheEntry(cacheKey, entry);
        return entry;
      }),
      catchError((err) => {
        console.warn(`Failed fetching API batch page ${page}:`, err);
        entry.exhausted = true;
        return of(entry);
      }),
    );
  }

  private collectContiguousApiItems(entry: ApiBatchCacheEntry): any[] {
    const items: any[] = [];
    let p = 0;
    while (entry.pages.has(p)) {
      items.push(...(entry.pages.get(p) || []));
      p++;
    }
    return items;
  }

  private hasEnoughApiItems(
    apiItems: any[],
    exhausted: boolean,
    targetCount: number,
    plugmanMods: any[],
  ): boolean {
    if (exhausted) return true;
    if (apiItems.length >= targetCount) return true;
    if (apiItems.length === 0) return false;

    const lastApiTs = apiItems[apiItems.length - 1]._sortTs || 0;
    let plugmanAhead = 0;
    for (const pm of plugmanMods) {
      if (pm._sortTs > lastApiTs) {
        plugmanAhead++;
      } else {
        break; // plugmanMods is sorted descending by _sortTs
      }
    }
    return apiItems.length + plugmanAhead >= targetCount;
  }

  private mergeSortedMods(apiItems: any[], plugmanItems: any[]): any[] {
    const merged: any[] = [];
    let i = 0;
    let j = 0;

    while (i < apiItems.length && j < plugmanItems.length) {
      if (apiItems[i]._sortTs >= plugmanItems[j]._sortTs) {
        merged.push(apiItems[i++]);
      } else {
        merged.push(plugmanItems[j++]);
      }
    }
    while (i < apiItems.length) merged.push(apiItems[i++]);
    while (j < plugmanItems.length) merged.push(plugmanItems[j++]);

    return merged;
  }

  private setApiCacheEntry(key: string, entry: ApiBatchCacheEntry): void {
    this.apiQueryCache.set(key, entry);
    if (this.apiQueryCache.size > MAX_CACHE_QUERIES) {
      let oldestKey: string | null = null;
      let oldestTime = Infinity;
      for (const [k, v] of this.apiQueryCache.entries()) {
        if (k !== key && v.lastAccessed < oldestTime) {
          oldestTime = v.lastAccessed;
          oldestKey = k;
        }
      }
      if (oldestKey !== null) {
        this.apiQueryCache.delete(oldestKey);
      }
    }
  }

  private normalizeApiResponse(data: any, pageSize: number, currentPage: number): ModsQueryResult {
    let rawMods: any[] = [];
    let total = 0;

    if (Array.isArray(data)) {
      rawMods = data;
      if (rawMods.length === pageSize) {
        total = (currentPage + 2) * pageSize;
      } else {
        total = currentPage * pageSize + rawMods.length;
      }
    } else if (data && Array.isArray(data.mods)) {
      rawMods = data.mods;
      total =
        typeof data.total === 'number'
          ? data.total
          : data.pagination?.total || rawMods.length;
    }

    return {
      mods: rawMods.map((m) => this.normalizeApiMod(m)),
      total,
    };
  }

  normalizeApiMod(mod: any): any {
    const title = this.extractApiModTitle(mod);
    const dateRaw = mod.uploadedOn || mod.updatedAt || mod.createdAt || '';
    const parsedTs = dateRaw ? Date.parse(dateRaw) : 0;

    return {
      ...mod,
      source: 'api',
      title,
      displayDate: this.formatDisplayDate(dateRaw),
      _sortTs: isNaN(parsedTs) ? 0 : parsedTs,
    };
  }

  private normalizePlugmanMod(
    pluginKey: string,
    plugin: any,
    categoryKey: PlugmanCategoryKey,
    categoryLabel: string,
  ): any | null {
    const versionEntries = Object.entries<any>(plugin?.versions || {});
    if (versionEntries.length === 0) return null;

    const versions: PlugmanVersionInfo[] = versionEntries
      .map(([version, info]) => {
        const { timestamp, isoDate } = this.parsePlugmanDate(info?.released_on);
        const commitSha = info?.commit_sha || 'main';
        const releasedOn = info?.released_on || '';
        return {
          version,
          apiVersion: info?.api_version,
          minEngineBuild: info?.min_engine_build,
          commitSha,
          releasedOn,
          isoDate,
          displayDate: this.formatDisplayDate(isoDate || releasedOn),
          timestamp,
          md5sum: info?.md5sum,
          rawUrl: `${PLUGMAN_RAW_BASE}/${commitSha}/plugins/${categoryKey}/${pluginKey}.py`,
        };
      })
      .sort((a, b) => {
        if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
        return this.compareSemverDesc(a.version, b.version);
      });

    const latest = versions[0];
    const earliest = versions[versions.length - 1];
    const authors: any[] = Array.isArray(plugin?.authors) ? plugin.authors : [];
    const authorNames = authors
      .map((a) => a?.name)
      .filter(Boolean)
      .join(', ');

    const fileName = `${pluginKey}.py`;
    const description = plugin?.description || '';
    const displayDate = this.formatDisplayDate(latest.isoDate || latest.releasedOn);

    return {
      messageId: `plugman-${categoryKey}-${pluginKey}`,
      pluginKey,
      source: 'plugman',
      category: categoryLabel,
      categoryKey,
      title: fileName,
      description,
      uploaderUsername: authorNames || 'Community',
      authors,
      externalUrl: plugin?.external_url || '',
      githubUrl: `${PLUGMAN_GITHUB_BLOB_BASE}/plugins/${categoryKey}/${fileName}`,
      latestVersion: latest.version,
      apiVersion: latest.apiVersion,
      minEngineBuild: latest.minEngineBuild,
      versions,
      uploadedOn: latest.isoDate || latest.releasedOn,
      publishedOn: earliest.isoDate || earliest.releasedOn,
      displayDate,
      attachments: [
        {
          fileName,
          fileId: latest.rawUrl,
        },
      ],
      _sortTs: latest.timestamp,
      _searchText: `${fileName} ${pluginKey} ${description} ${authorNames} ${categoryLabel}`.toLowerCase(),
    };
  }

  private extractApiModTitle(mod: any): string {
    let title = '';
    if (mod?.attachments && mod.attachments.length > 0) {
      for (const attach of mod.attachments) {
        if (
          attach.fileName?.endsWith('.py') ||
          attach.fileName?.endsWith('.zip') ||
          attach.fileName?.endsWith('.rar')
        ) {
          title = attach.fileName;
          break;
        }
      }
      if (!title) title = mod.attachments[0].fileName || '';
    }
    return title || 'Community Mod';
  }

  private parsePlugmanDate(dateStr: string | undefined): {
    timestamp: number;
    isoDate: string;
  } {
    if (!dateStr) return { timestamp: 0, isoDate: '' };
    const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec(dateStr.trim());
    if (match) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      const year = Number(match[3]);
      return {
        timestamp: Date.UTC(year, month - 1, day, 12, 0, 0),
        isoDate: `${match[3]}-${match[2]}-${match[1]}`,
      };
    }
    const parsed = Date.parse(dateStr);
    return {
      timestamp: isNaN(parsed) ? 0 : parsed,
      isoDate: dateStr,
    };
  }

  private compareSemverDesc(a: string, b: string): number {
    const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
    const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(pa.length, pb.length);
    for (let i = 0; i < len; i++) {
      const diff = (pb[i] || 0) - (pa[i] || 0);
      if (diff !== 0) return diff;
    }
    return b.localeCompare(a);
  }

  private formatDisplayDate(dateStr: string): string {
    if (!dateStr) return '';
    const parsed = Date.parse(dateStr);
    if (isNaN(parsed)) return dateStr;
    try {
      return new Date(parsed).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      });
    } catch {
      return dateStr;
    }
  }
}
