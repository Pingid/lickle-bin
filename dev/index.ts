import prand from 'pure-rand'

/**
 * Generates a random UTF-8 string of at least minByteSize.
 * Includes multi-byte characters (Unicode).
 */
export const randomString = (minByteSize: number, seed = Date.now()): string => {
  let rng = prand.xoroshiro128plus(seed)
  let currentByteSize = 0
  const chunks: string[] = []

  while (currentByteSize < minByteSize) {
    let [codePoint, nextRng] = prand.uniformIntDistribution(0, 0x10ffff, rng)
    rng = nextRng

    if (codePoint >= 0xd800 && codePoint <= 0xdfff) continue

    const char = String.fromCodePoint(codePoint)

    // 3. Calculate UTF-8 byte size of this specific character
    const charByteSize = Buffer.byteLength(char, 'utf8')

    chunks.push(char)
    currentByteSize += charByteSize
  }

  return chunks.join('')
}
