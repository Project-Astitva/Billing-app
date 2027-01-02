/**
 * HTTP security headers sent with every page (wired up in next.config.ts).
 *
 * Content-Security-Policy says where the page may load code, styles, images and data from, so an
 * injected <script src="https://evil…"> or a form posting to another site is blocked by the browser.
 *
 * Why some entries are wider than "self":
 * - script-src 'unsafe-inline': Next.js puts small inline scripts in every page to start React.
 *   Allowing only those by nonce would make every page uncacheable; React already escapes all
 *   text we show, which is the main XSS protection.
 * - style-src 'unsafe-inline': PrimeReact and next/font add <style> tags at runtime.
 * - cdn.jsdelivr.net + blob: + 'wasm-unsafe-eval': the customer screenshot reader (tesseract.js)
 *   downloads its OCR engine and English data from jsDelivr and runs it in a Web Worker.
 * - In development only: 'unsafe-eval' and ws: for Next.js hot reload.
 */

const OCR_CDN = "https://cdn.jsdelivr.net";

export function contentSecurityPolicy(isDev: boolean): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", OCR_CDN, ...(isDev ? ["'unsafe-eval'"] : [])],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", OCR_CDN, ...(isDev ? ["ws:", "wss:"] : [])],
    "worker-src": ["'self'", "blob:"],
    "frame-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  const policy = Object.entries(directives).map(([name, values]) => `${name} ${values.join(" ")}`);
  if (!isDev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

export function securityHeaders(isDev: boolean): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(isDev) },
    // Nobody may show our pages inside a frame on their site (clickjacking).
    { key: "X-Frame-Options", value: "DENY" },
    // The browser must trust our Content-Type and not guess (e.g. run a text file as script).
    { key: "X-Content-Type-Options", value: "nosniff" },
    // Other sites see only our domain in the Referer header, never the page address (bill ids).
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // Features the app never uses stay switched off, even if a script asks for them.
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    // HTTPS only for two years. Left out on localhost, which is plain HTTP.
    ...(isDev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
  ];
}
