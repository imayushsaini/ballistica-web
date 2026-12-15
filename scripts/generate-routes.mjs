import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const routesFilePath = path.join(rootDir, 'routes.txt');

const BASE_ROUTES = [
  '/home',
  '/mods',
  '/gallery',
  '/download',
  '/public-servers',
  '/servers',
  '/players',
  '/blog',
  '/blog/host-bombsquad-server-free',
  '/pluginmanager',
  '/free-server',
  '/support',
  '/baport',
  '/playstation',
  '/bs4ps',
];

const MODS_API_URL = 'https://mods.69420555.xyz/mods?size=25';
const PLUGMAN_CATEGORIES = ['maps', 'minigames', 'utilities'];
const PLUGMAN_RAW_BASE =
  'https://raw.githubusercontent.com/bombsquad-community/plugin-manager/main/plugins';
const MAX_PLUGMAN_PRERENDER_ROUTES = 30;

function parsePlugmanDate(dateStr) {
  const match = /^(\d{2})-(\d{2})-(\d{4})$/.exec((dateStr || '').trim());
  if (!match) return 0;
  return Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
}

async function fetchWithTimeout(url, timeoutMs = 15000) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

async function fetchLatestModRoutes() {
  const modRoutes = [];

  try {
    console.log(`[generate-routes] Fetching latest mods for SEO prerendering from: ${MODS_API_URL}`);
    const res = await fetchWithTimeout(MODS_API_URL, 20000);
    if (res.ok) {
      const data = await res.json();
      const modsList = Array.isArray(data)
        ? data
        : data && Array.isArray(data.mods)
          ? data.mods
          : [];

      for (const mod of modsList) {
        const modId = mod.messageId || mod.id;
        if (modId && String(modId).length > 4) {
          modRoutes.push(`/mods/${modId}`);
        }
      }
      console.log(`[generate-routes] Discovered ${modRoutes.length} API mod pages to prerender.`);
    }
  } catch (err) {
    console.warn(`[generate-routes] Warning: Failed fetching mods from ${MODS_API_URL}:`, err.message);
  }

  return modRoutes;
}

async function fetchLatestPlugmanRoutes() {
  const entries = [];

  await Promise.all(
    PLUGMAN_CATEGORIES.map(async (cat) => {
      const url = `${PLUGMAN_RAW_BASE}/${cat}.json`;
      try {
        const res = await fetchWithTimeout(url, 15000);
        if (!res.ok) return;
        const data = await res.json();
        const plugins = data?.plugins || {};
        for (const [pluginKey, plugin] of Object.entries(plugins)) {
          const versions = Object.values(plugin?.versions || {});
          let latestTs = 0;
          for (const v of versions) {
            const ts = parsePlugmanDate(v?.released_on);
            if (ts > latestTs) latestTs = ts;
          }
          entries.push({
            route: `/mods/plugman-${cat}-${pluginKey}`,
            latestTs,
          });
        }
      } catch (err) {
        console.warn(`[generate-routes] Warning: Failed fetching Plugman ${cat}.json:`, err.message);
      }
    }),
  );

  entries.sort((a, b) => b.latestTs - a.latestTs);
  const selected = entries.slice(0, MAX_PLUGMAN_PRERENDER_ROUTES).map((e) => e.route);
  console.log(`[generate-routes] Discovered ${selected.length} Plugman mod pages to prerender.`);
  return selected;
}

async function main() {
  const [apiModRoutes, plugmanRoutes] = await Promise.all([
    fetchLatestModRoutes(),
    fetchLatestPlugmanRoutes(),
  ]);
  const allRoutes = Array.from(new Set([...BASE_ROUTES, ...apiModRoutes, ...plugmanRoutes]));

  fs.writeFileSync(routesFilePath, allRoutes.join('\n') + '\n', 'utf8');
  console.log(`[generate-routes] Wrote ${allRoutes.length} routes to ${routesFilePath}`);
}

main().catch((err) => {
  console.error('[generate-routes] Error generating routes:', err);
  // Ensure fallback routes.txt exists so prerender doesn't fail
  fs.writeFileSync(routesFilePath, BASE_ROUTES.join('\n') + '\n', 'utf8');
  console.log(`[generate-routes] Wrote ${BASE_ROUTES.length} base fallback routes.`);
});
