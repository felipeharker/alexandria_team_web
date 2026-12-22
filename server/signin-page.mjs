// The sign-in page and the rules around it, apart from the gate so that two programs can use them: the gate itself
// (gate.mjs), and the Worker in front of it (cloudflare/worker.js), which answers people without a sign-in so that
// the container can sleep. Nothing here may need Node or a secret.

export const SESSION_COOKIE = 'alexandria_session';

export const HUB_HEADERS = {
	'X-Robots-Tag': 'noindex, nofollow',
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'same-origin',
};

// Where to go after signing in: an address on this site, never another site's, never the sign-in itself.
export function nextAddress(value) {
	const next = String(value || '');
	if (!next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || next.length > 2000) return '/';
	return /^\/sign(in|out)\b/.test(next) ? '/' : next;
}

// The sign-in page's address for someone who asked for this one.
export function signInAddress(url) {
	const here = url.pathname + url.search;
	return here === '/' ? '/signin' : `/signin?next=${encodeURIComponent(here)}`;
}

const escape = (text) =>
	String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// The hub's colours (src/styles/theme.css): greys, and its one blue for the button.
const STYLE = `
	:root { color-scheme: dark; --bg: #131619; --panel: #1b1f24; --ink: #e7eaee; --soft: #9aa3ae; --rule: #2b3036;
		--field: #131619; --button: #6fb1f0; --button-ink: #131619; --error: #ff8b85; }
	:root[data-theme='light'] { color-scheme: light; --bg: #f6f7f9; --panel: #ffffff; --ink: #1b1f24;
		--soft: #5d6570; --rule: #e2e5e9; --field: #ffffff; --button: #1d5fa8; --button-ink: #ffffff; --error: #b42318; }
	* { box-sizing: border-box; }
	body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; background: var(--bg); color: var(--ink);
		font: 16px/1.5 Inter, system-ui, -apple-system, 'Segoe UI', sans-serif; }
	main { width: 100%; max-width: 22rem; padding: 2rem 1.75rem; background: var(--panel); border: 1px solid var(--rule); border-radius: 8px; }
	img { display: block; margin-bottom: 1.25rem; }
	h1 { font-size: 1.25rem; line-height: 1.3; margin: 0 0 0.25rem; }
	p { margin: 0; color: var(--soft); }
	form { display: grid; gap: 1rem; margin-top: 1.5rem; }
	label { display: grid; gap: 0.35rem; font-size: 0.875rem; font-weight: 600; }
	input { font: inherit; font-size: 1rem; font-weight: 400; color: var(--ink); background: var(--field); border: 1px solid var(--rule);
		border-radius: 6px; padding: 0.55rem 0.7rem; }
	input:focus { outline: 2px solid var(--soft); outline-offset: 1px; }
	button { font: inherit; font-weight: 600; color: var(--button-ink); background: var(--button); border: 0; border-radius: 6px;
		padding: 0.65rem 1rem; cursor: pointer; margin-top: 0.25rem; }
	.message { margin-top: 1.25rem; color: var(--error); font-size: 0.9375rem; }
	.message.plain { color: var(--soft); }
	.note { margin-top: 1rem; font-size: 0.8125rem; }
`;

// Light or dark as chosen in the hub's menu, which Starlight saves in the browser as starlight-theme; the system's when
// that is Auto or was never set. The office tools read the same key (alexandria_office, public/shared/theme.js).
const THEME = `(() => {
	let chosen = '';
	try { chosen = localStorage.getItem('starlight-theme'); } catch {}
	const light = chosen === 'light' || (chosen !== 'dark' && matchMedia('(prefers-color-scheme: light)').matches);
	document.documentElement.dataset.theme = light ? 'light' : 'dark';
})();`;

export const page = (title, body) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<script>${THEME}</script>
<meta name="robots" content="noindex, nofollow">
<title>${title}</title>
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>${STYLE}</style>
<main>${body}</main>
</html>
`;

export function signInPage({ next = '/', name = '', message = '', plain = false } = {}) {
	const body = `
<img src="/favicon.svg" alt="" width="40" height="40">
<h1>Sign In to Alexandria</h1>
<p>The office's tools, guides and standards.</p>
${message ? `<p class="message${plain ? ' plain' : ''}" role="alert">${message}</p>` : ''}
<form method="post" action="/signin">
	<input type="hidden" name="next" value="${escape(next)}">
	<label>Username <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required value="${escape(name)}"${name ? '' : ' autofocus'}></label>
	<label>Passcode <input name="passcode" type="password" autocomplete="current-password" required${name ? ' autofocus' : ''}></label>
	<button type="submit">Sign In</button>
</form>
<p class="note">You’ll stay signed in on this browser for 30 days.</p>`;
	return page('Sign In to Alexandria', body);
}
