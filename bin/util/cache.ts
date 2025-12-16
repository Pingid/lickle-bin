import { promises as fs } from 'node:fs'
import { resolve, join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { fix_owner } from './util.js'

// Define the shape of the stored data
interface CacheEntry<T> {
  value: T
  timestamp: number
}

interface CacheOptions {
  dir: string
  key?: string
  /** Default time-to-live in milliseconds. If 0, never expires. */
  defaultTTL?: number
}

export const createFileCache = (config: CacheOptions) => {
  const { dir, defaultTTL = 0 } = config

  // Helper to resolve paths
  const getFilePath = (key: string) => resolve(dir, `${config.key ? `${config.key}-${key}` : key}.json`)

  // Concurrency handling for directory creation
  let initPromise: Promise<void> | null = null

  const ensureDir = async () => {
    if (initPromise) return initPromise

    initPromise = (async () => {
      await fs.mkdir(dir, { recursive: true })
      await fix_owner(dir).catch(() => {}) // Ignore owner errors if not critical
    })()

    return initPromise
  }

  /**
   * Internal helper to read file safely.
   * Returns null if missing, expired, or corrupt.
   */
  const readEntry = async <T>(key: string, ttl: number = defaultTTL): Promise<CacheEntry<T> | null> => {
    try {
      const path = getFilePath(key)
      const content = await fs.readFile(path, 'utf8')
      const entry = JSON.parse(content) as CacheEntry<T>

      // Check expiration
      if (ttl > 0 && Date.now() - entry.timestamp > ttl) {
        // Optional: delete expired file in background
        fs.unlink(path).catch(() => {})
        return null
      }

      return entry
    } catch (error: any) {
      // Return null on "File Not Found" (ENOENT) or JSON parse error
      if (error.code === 'ENOENT' || error instanceof SyntaxError) {
        return null
      }
      throw error // Re-throw permission errors, etc.
    }
  }

  /**
   * Atomic Write: Writes to a temp file then renames.
   * Prevents corrupt files if process crashes during write.
   */
  const set = async <T>(key: string, value: T): Promise<void> => {
    await ensureDir()
    const finalPath = getFilePath(key)
    const tempPath = join(dir, `.tmp-${randomUUID()}`)

    const entry: CacheEntry<T> = { value, timestamp: Date.now() }

    try {
      await fs.writeFile(tempPath, JSON.stringify(entry))
      await fix_owner(tempPath).catch(() => {})
      await fs.rename(tempPath, finalPath)
    } catch (e) {
      // Clean up temp file if something went wrong
      await fs.unlink(tempPath).catch(() => {})
      throw e
    }
  }

  const get = async <T>(key: string): Promise<T | null> => {
    const entry = await readEntry<T>(key)
    return entry ? entry.value : null
  }

  const remove = async (key: string) => {
    const path = getFilePath(key)
    await fs.unlink(path).catch(() => {})
  }

  return {
    set,
    get,
    remove,
    /**
     * Wraps a function with caching logic.
     * @param opts.ttl Override default TTL for this specific call (ms)
     * @param opts.refresh Force a refresh regardless of cache existence
     */
    with: <A extends any[], R>(
      opts: { key: string; refresh?: boolean; ttl?: number },
      cb: (...args: A) => Promise<R> | R,
    ) => {
      return async (...args: A): Promise<R> => {
        // 1. Try to get cached entry first
        if (!opts.refresh) {
          const entry = await readEntry<R>(opts.key, opts.ttl ?? defaultTTL)
          if (entry) return entry.value
        }

        // 2. Cache miss or refresh forced: Execute callback
        const value = await cb(...args)

        // 3. Save result asynchronously (don't block return)
        await set(opts.key, value)

        return value
      }
    },
  }
}
