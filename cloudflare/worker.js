// The Worker in front of the gate on Cloudflare. The gate (server/gate.mjs)
// runs unchanged in a container (../Dockerfile). This starts it when it is
// asleep and passes it the requests of people who are signed in or signing in.
// It answers everyone else itself, so bots don't keep the container awake.
// wrangler.jsonc, at the root, sets it up.
import { DurableObject } from 'cloudflare:workers';
import icon from '../public/favicon.svg';
import { HUB_HEADERS, SESSION_COOKIE, nextAddress, page, signInAddress, signInPage } from '../server/signin-page.mjs';

// The port the gate listens on inside the container.
const PORT = 8080;
// The container stops after this long with no request, and the next visit
// starts it again in a few seconds. It keeps nothing: sign-ins are cookies,
// and the office tools are fetched again at every start.
const SLEEP_AFTER_MS = 15 * 60 * 1000;
// The gate's settings (README.md, Sign-in). They are set as secrets on the
// Worker in Cloudflare (Settings, Variables and Secrets), never here.
const SETTINGS = ['HUB_USERS', 'SESSION_SECRET', 'GITHUB_TOKEN', 'BOARDS_TOKEN', 'OFFICE_REPO'];

export class Gate extends DurableObject {
  // The one start in progress, shared by the requests that arrive during it.
  starting;

  constructor(ctx, env) {
    super(ctx, env);
    // This object restarts on every deploy while its container keeps running:
    // give the container its sleep timer again.
    if (ctx.container.running) {
      void ctx.blockConcurrencyWhile(() => ctx.container.setInactivityTimeout(SLEEP_AFTER_MS));
    }
  }

  async fetch(request) {
    try {
      this.starting ??= this.startAndWait().finally(() => {
        this.starting = undefined;
      });
      await this.starting;
    } catch (error) {
      console.error('The container did not start:', error);
      return new Response('The site is starting. Try again in a moment.\n', {
        status: 503,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '5' },
      });
    }
    const url = new URL(request.url);
    url.protocol = 'http:';
    url.host = 'container';
    const forwarded = new Request(url, request);
    forwarded.headers.delete('host');
    return this.ctx.container.getTcpPort(PORT).fetch(forwarded);
  }

  async startAndWait() {
    const container = this.ctx.container;
    const version = this.env.VERSION.id;
    // A container started by an earlier deploy still runs that deploy's image
    // and settings: stop it, so every deploy and every changed setting takes
    // effect on the next request.
    if (container.running && (await this.isStale(version))) await this.stop();
    if (!container.running) {
      const settings = SETTINGS.filter((key) => this.env[key]).map((key) => [key, String(this.env[key])]);
      container.start({
        image: container.images.app,
        // 1/16 vCPU, 256 MiB memory, 2 GB disk: the smallest, and enough.
        instance: 'lite',
        // The gate reads the office tools and the boards from GitHub.
        enableInternet: true,
        env: { PORT: String(PORT), NODE_ENV: 'production', ...Object.fromEntries(settings) },
        labels: { version },
      });
    }
    await container.setInactivityTimeout(SLEEP_AFTER_MS);

    const port = container.getTcpPort(PORT);
    let lastError;
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        const response = await port.fetch('http://container/healthz', { signal: AbortSignal.timeout(1000) });
        await response.body?.cancel();
        if (!response.ok) throw new Error(`The health check answered ${response.status}`);
        return;
      } catch (error) {
        lastError = error;
        await scheduler.wait(200);
      }
    }
    throw new Error(`The gate did not answer on port ${PORT}`, { cause: lastError });
  }

  // True when the running container was started by another version of this
  // Worker. A container that is still starting has no details yet.
  async isStale(version) {
    const info = await this.ctx.container.inspect();
    return Boolean(info?.image) && info.labels?.version !== version;
  }

  // Asks the gate to stop (it finishes its open requests on SIGTERM), and
  // ends the container if it has not gone in ten seconds.
  async stop() {
    const container = this.ctx.container;
    const gone = container.monitor().catch(() => {});
    container.signal(15);
    await Promise.race([gone, scheduler.wait(10000)]);
    if (container.running) await container.destroy();
    for (let attempt = 0; container.running && attempt < 50; attempt++) await scheduler.wait(100);
  }
}

const html = (request, status, text) =>
  new Response(request.method === 'HEAD' ? null : text, {
    status,
    headers: { ...HUB_HEADERS, 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });

// The answer for a visitor with no sign-in cookie, as the gate would give it,
// or null when it takes the gate. Whether a cookie is good is for the gate
// alone to say: nothing behind the sign-in is ever sent from here.
function withoutGate(request) {
  const url = new URL(request.url);
  // Cloudflare asks for this every few minutes on behalf of Render, which had
  // this address before. It is not Render's any more, so there is nothing here.
  if (url.pathname.startsWith('/.well-known/cf-custom-hostname-challenge/')) {
    return new Response('Not found\n', { status: 404 });
  }
  const cookies = (request.headers.get('cookie') || '').split(';').map((part) => part.split('=')[0].trim());
  if (cookies.includes(SESSION_COOKIE)) return null;
  if (['/healthz', '/signout'].includes(url.pathname)) return null;
  const reading = request.method === 'GET' || request.method === 'HEAD';
  // The sign-in page's icon, which bots that run a real browser load too.
  if (url.pathname === '/favicon.svg' && reading) {
    return new Response(request.method === 'HEAD' ? null : icon, {
      headers: { ...HUB_HEADERS, 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400' },
    });
  }
  if (url.pathname === '/signin') {
    if (!reading) return null;
    const out = url.searchParams.has('out');
    const next = nextAddress(url.searchParams.get('next'));
    return html(request, 200, signInPage({ next, message: out ? 'You’re signed out.' : '', plain: out }));
  }
  if (!reading) return html(request, 401, page('Sign In First', '<h1>Sign In First</h1><p>Sign in to use this site.</p>'));
  return new Response(null, {
    status: 303,
    headers: { ...HUB_HEADERS, location: signInAddress(url), 'cache-control': 'no-store' },
  });
}

export default {
  // One container serves everyone: the gate counts wrong sign-in tries in
  // its own memory.
  fetch(request, env) {
    return withoutGate(request) ?? env.GATE.getByName('main').fetch(request);
  },
};
