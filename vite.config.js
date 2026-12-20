var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __spreadArray = (this && this.__spreadArray) || function (to, from, pack) {
    if (pack || arguments.length === 2) for (var i = 0, l = from.length, ar; i < l; i++) {
        if (ar || !(i in from)) {
            if (!ar) ar = Array.prototype.slice.call(from, 0, i);
            ar[i] = from[i];
        }
    }
    return to.concat(ar || Array.prototype.slice.call(from));
};
var _a;
var _b;
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { createRequire } from 'node:module';
var APP_VERSION = createRequire(import.meta.url)('./package.json').version;
// The dev-server host settings (VITE_DEV_ORIGIN, VITE_DEV_HOST, VITE_DEV_BASE) are read from
// process.env below. Also pick them up from a gitignored .env.local, so a personal test host
// lives on your own machine rather than in the repo. A value set in the shell still wins.
for (var _i = 0, _c = Object.entries(loadEnv('development', process.cwd(), 'VITE_DEV_')); _i < _c.length; _i++) {
    var _d = _c[_i], key = _d[0], value = _d[1];
    (_a = (_b = process.env)[key]) !== null && _a !== void 0 ? _a : (_b[key] = value);
}
var VENDOR_CHUNK_RULES = [
    {
        chunk: 'vendor-react',
        packages: ['react', 'react-dom', 'react-router-dom'],
    },
    {
        chunk: 'vendor-editor',
        packages: ['@tiptap'],
    },
    {
        chunk: 'vendor-ui',
        packages: ['lucide-react', '@radix-ui'],
    },
    {
        chunk: 'vendor-audio',
        packages: ['tone'],
    },
    {
        chunk: 'vendor-utils',
        packages: ['jszip', 'pdf-lib'],
    },
];
function resolveManualChunk(id) {
    var _a, _b;
    if (!id.includes('/node_modules/'))
        return undefined;
    var modulePath = id.split('/node_modules/')[1];
    if (!modulePath)
        return undefined;
    for (var _i = 0, VENDOR_CHUNK_RULES_1 = VENDOR_CHUNK_RULES; _i < VENDOR_CHUNK_RULES_1.length; _i++) {
        var rule = VENDOR_CHUNK_RULES_1[_i];
        if (rule.packages.some(function (pkg) { return id.includes("/node_modules/".concat(pkg, "/")) || id.includes("/node_modules/".concat(pkg)); })) {
            return rule.chunk;
        }
    }
    var pathSegments = modulePath.split('/');
    var packageName = ((_a = pathSegments[0]) === null || _a === void 0 ? void 0 : _a.startsWith('@'))
        ? "".concat(pathSegments[0], "/").concat((_b = pathSegments[1]) !== null && _b !== void 0 ? _b : '')
        : pathSegments[0];
    if (!packageName)
        return undefined;
    return "vendor-".concat(packageName.replace('@', '').replace('/', '-'));
}
function resolveProxyUri() {
    var _a;
    var proxyUriTemplate = process.env.VSCODE_PROXY_URI;
    if (!proxyUriTemplate)
        return null;
    var devPort = (_a = process.env.PORT) !== null && _a !== void 0 ? _a : '5173';
    return proxyUriTemplate.includes('{{port}}')
        ? proxyUriTemplate.replace('{{port}}', devPort)
        : proxyUriTemplate;
}
function resolveDevBaseFromProxyUri() {
    var proxyUri = resolveProxyUri();
    if (!proxyUri)
        return null;
    try {
        return new URL(proxyUri).pathname || '/';
    }
    catch (_a) {
        return null;
    }
}
function resolveAllowedHostFromProxyUri() {
    var proxyUri = resolveProxyUri();
    if (!proxyUri)
        return null;
    try {
        return new URL(proxyUri).host;
    }
    catch (_a) {
        return null;
    }
}
// A public dev origin served by a dedicated subdomain reverse-proxied straight to Vite
// (no path prefix) — e.g. `VITE_DEV_ORIGIN=https://test.example.com npm run dev`. When set,
// the dev server uses base '/', trusts that host, and points the HMR websocket at it so
// live reload works through the proxy's TLS.
function resolveDevOrigin() {
    if (!process.env.VITE_DEV_ORIGIN)
        return null;
    try {
        return new URL(process.env.VITE_DEV_ORIGIN);
    }
    catch (_a) {
        return null;
    }
}
// Set base to './' for GitHub Pages subdirectory deployment.
// Override with VITE_BASE env var if deploying to a custom domain root.
var devOrigin = resolveDevOrigin();
export default defineConfig(function (_a) {
    var _b, _c, _d, _e;
    var command = _a.command;
    return ({
        define: {
            __APP_VERSION__: JSON.stringify(APP_VERSION),
        },
        plugins: [
            react(),
            VitePWA({
                registerType: 'autoUpdate',
                includeAssets: [
                    'icon.png',
                    'favicon.svg',
                    'logo.svg',
                    'apple-touch-icon.png',
                ],
                manifest: {
                    name: 'GIGBOY',
                    short_name: 'GIGBOY',
                    description: 'Your songs. Your stage.',
                    theme_color: '#1a6fc4',
                    background_color: '#ffffff',
                    display: 'standalone',
                    scope: './',
                    start_url: './',
                    orientation: 'portrait',
                    icons: [
                        { src: 'pwa-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
                        { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
                        { src: 'pwa-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
                    ],
                },
                workbox: {
                    cleanupOutdatedCaches: true,
                    globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,woff2}'],
                    navigateFallback: '/index.html',
                    navigateFallbackDenylist: [/^\/api\//],
                    runtimeCaching: [
                        {
                            // Cache regular JSON API GETs, but never the SSE session stream (an infinite
                            // text/event-stream Workbox would try to clone and buffer) or recording
                            // downloads (Range / 206 partial responses must not be cached or reassembled
                            // by the service worker). Both misbehave badly in the installed PWA.
                            urlPattern: function (_a) {
                                var url = _a.url, request = _a.request;
                                return url.pathname.startsWith('/api/')
                                    && request.method === 'GET'
                                    && !url.pathname.endsWith('/session/stream')
                                    // A stale (or service-worker-delayed) clock reading would put the shared beat off.
                                    && url.pathname !== '/api/time'
                                    && !/\/recordings\/[^/]+\/download$/.test(url.pathname);
                            },
                            handler: 'NetworkFirst',
                            options: {
                                cacheName: 'api-cache',
                                networkTimeoutSeconds: 10,
                                expiration: {
                                    maxEntries: 100,
                                    maxAgeSeconds: 60 * 60 * 24,
                                },
                            },
                        },
                        {
                            urlPattern: function (_a) {
                                var request = _a.request;
                                return request.destination === 'document';
                            },
                            handler: 'NetworkFirst',
                            options: {
                                cacheName: 'html-cache',
                                networkTimeoutSeconds: 3,
                                expiration: {
                                    maxEntries: 20,
                                    maxAgeSeconds: 60 * 60 * 24,
                                },
                            },
                        },
                    ],
                },
                devOptions: {
                    // Avoid noisy dev-only SW registration and no-op fetch warnings.
                    enabled: false,
                },
            }),
        ],
        // In Docker + browser VS Code, dev URLs are commonly exposed via a proxy path.
        // Applies to `build` too so a local `npm run build` + `server:dev` preview (single-origin,
        // no dev-server API proxy) resolves assets correctly. VSCODE_PROXY_URI is only set inside
        // the code-server container, so real production builds (e.g. the Docker image) are unaffected
        // and still fall back to '/'. Override with VITE_DEV_BASE if your proxy path differs.
        base: (_b = process.env.VITE_BASE) !== null && _b !== void 0 ? _b : (command === 'serve'
            ? (devOrigin ? '/' : ((_d = (_c = process.env.VITE_DEV_BASE) !== null && _c !== void 0 ? _c : resolveDevBaseFromProxyUri()) !== null && _d !== void 0 ? _d : '/'))
            : ((_e = resolveDevBaseFromProxyUri()) !== null && _e !== void 0 ? _e : '/')),
        server: __assign({ host: true, 
            // 5173 is Vite's default; naming it explicitly lets `dev:demo` claim the one port your
            // VITE_DEV_ORIGIN proxy forwards to. strictPort only under a devOrigin, so a plain
            // `npm run dev` still falls through to the next free port as before -- and starting a
            // second project's `dev:demo` while one holds the port fails loudly instead of drifting
            // to a port the proxy isn't pointed at.
            port: process.env.PORT ? Number(process.env.PORT) : 5173, strictPort: Boolean(devOrigin), allowedHosts: Array.from(new Set(__spreadArray(__spreadArray(__spreadArray([
                'localhost',
                '127.0.0.1'
            ], (devOrigin ? [devOrigin.hostname] : []), true), (process.env.VITE_DEV_HOST ? [process.env.VITE_DEV_HOST] : []), true), (resolveAllowedHostFromProxyUri() ? [resolveAllowedHostFromProxyUri()] : []), true))) }, (devOrigin
            ? {
                hmr: {
                    host: devOrigin.hostname,
                    protocol: devOrigin.protocol === 'https:' ? 'wss' : 'ws',
                    clientPort: devOrigin.port
                        ? Number(devOrigin.port)
                        : (devOrigin.protocol === 'https:' ? 443 : 80),
                },
            }
            : {})),
        test: {
            environment: 'jsdom',
            setupFiles: './src/test/setup.ts',
            hookTimeout: 60000, // PGlite-backed server tests run every migration in beforeAll; slow when run in parallel
        },
        build: {
            rollupOptions: {
                output: {
                    manualChunks: resolveManualChunk,
                },
            },
        },
    });
});
