/**
 * bcryptjs yalnızca tuz üretimi için `crypto.randomBytes` kullanır; hash/compare
 * saf JS'tir. Workers'ta `crypto` modülü olmadığı için bu shim Web Crypto'ya bağlanır.
 */
export function randomBytes(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return bytes;
}

export default { randomBytes };
