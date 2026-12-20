// Utilitários de codificação usados na comunicação com o GitHub.

/** Base64 de uma string UTF-8 (a API de conteúdo do GitHub exige base64). */
export function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(String(text));
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** Decodifica base64 (com quebras de linha, como o GitHub devolve) para UTF-8. */
export function base64ToUtf8(b64) {
  const binary = atob(String(b64).replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/**
 * SHA-1 de "blob" do Git para o conteúdo. É exatamente o `sha` que a API de
 * conteúdo do GitHub devolve para um arquivo; comparar os dois diz se o arquivo
 * remoto já tem o mesmo conteúdo, sem baixar nem decodificar nada.
 */
export async function gitBlobSha(text) {
  const body = new TextEncoder().encode(String(text));
  const header = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(header.length + body.length);
  all.set(header, 0);
  all.set(body, header.length);
  const digest = await crypto.subtle.digest('SHA-1', all);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** SHA-256 hexadecimal, usado como impressão digital do código (nunca do token). */
export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
