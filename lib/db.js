import pg from 'pg'

const pools = new Map()

function getPool(connectionString) {
  let pool = pools.get(connectionString)
  if (!pool) {
    pool = new pg.Pool({ connectionString, max: 10 })
    pools.set(connectionString, pool)
  }
  return pool
}

function buildQuery(strings, values) {
  let text = strings[0]
  for (let i = 0; i < values.length; i++) text += `$${i + 1}` + strings[i + 1]
  return text
}

// Drop-in replacement for @neondatabase/serverless's neon(url) tagged-template
// client (same `sql\`...\`` call shape, same sql.transaction(cb) shape) so no
// call site outside this file needs to change.
export function getDb(env) {
  const pool = getPool(env.DATABASE_URL)

  const sql = (strings, ...values) =>
    pool.query(buildQuery(strings, values), values).then((r) => r.rows)

  sql.transaction = async (callback) => {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      const tx = (strings, ...values) =>
        client.query(buildQuery(strings, values), values).then((r) => r.rows)
      const queries = await callback(tx)
      const results = await Promise.all(queries)
      await client.query('COMMIT')
      return results
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {})
      throw err
    } finally {
      client.release()
    }
  }

  return sql
}
