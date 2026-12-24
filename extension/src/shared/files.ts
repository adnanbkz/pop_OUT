// The extension's own files: the pets, what they say and the letters. This is the only place that
// uses fetch, and only with addresses made by chrome.runtime.getURL, so nothing here can go online
// (tests/privacy.test.ts checks it).

export async function ownFile(path: string): Promise<Response> {
  const res = await fetch(chrome.runtime.getURL(path));
  if (!res.ok) throw new Error(`missing ${path}`);
  return res;
}

export async function ownJson<T>(path: string): Promise<T> {
  return (await (await ownFile(path)).json()) as T;
}

/** The bytes of a file in base64, to send them inside a message. */
export async function ownBase64(path: string): Promise<string> {
  return bytesToBase64(new Uint8Array(await (await ownFile(path)).arrayBuffer()));
}

/** Bytes to base64, in chunks so a large image doesn't overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** The bytes of a base64 text. Uses the browser's fast decoder where it has one. */
export function base64Bytes(text: string): Uint8Array {
  const fast = (Uint8Array as unknown as { fromBase64?: (text: string) => Uint8Array }).fromBase64;
  if (fast) return fast(text);
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

/** The bytes and type inside a data: URL. */
export function dataUrlBytes(url: string): { type: string; bytes: Uint8Array } {
  return {
    type: /^data:([^;,]+)/.exec(url)?.[1] ?? 'image/png',
    bytes: base64Bytes(url.slice(url.indexOf(',') + 1)),
  };
}
