import { mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'

// Minimal stand-in for the Cloudflare R2 bucket binding (get/put/delete),
// backed by a local directory instead — used outside Cloudflare Pages where
// there is no R2. Mount PHOTOS_DIR on a persistent volume.
export function createFsPhotoStore(baseDir) {
  const pathFor = (key) => join(baseDir, key)

  return {
    async get(key) {
      try {
        const buf = await readFile(pathFor(key))
        const metaRaw = await readFile(pathFor(key) + '.meta.json', 'utf8').catch(() => '{}')
        const meta = JSON.parse(metaRaw)
        return {
          body: buf,
          httpMetadata: { contentType: meta.contentType },
          httpEtag: createHash('md5').update(buf).digest('hex'),
        }
      } catch (err) {
        if (err.code === 'ENOENT') return null
        throw err
      }
    },

    async put(key, data, options = {}) {
      const path = pathFor(key)
      await mkdir(dirname(path), { recursive: true })
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
      await writeFile(path, buf)
      await writeFile(
        path + '.meta.json',
        JSON.stringify({ contentType: options.httpMetadata?.contentType })
      )
    },

    async delete(key) {
      await rm(pathFor(key), { force: true })
      await rm(pathFor(key) + '.meta.json', { force: true })
    },
  }
}
