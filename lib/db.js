import pg from 'pg'

const pools = new Map()
const requestPools = new WeakMap()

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

// Returns a parameterized SQL tag with transaction support.
export function getDb(context) {
  const pool = context.waitUntil
    ? getRequestPool(context)
    : getPool(context.env.DATABASE_URL)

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

// Pages Functions cannot reuse PostgreSQL sockets opened by another request.
function getRequestPool(context) {
  let pool = requestPools.get(context.data)
  if (!pool) {
    pool = new pg.Pool({ connectionString: context.env.DATABASE_URL, max: 1 })
    requestPools.set(context.data, pool)
  }
  return pool
}

export async function closeRequestDb(context) {
  const pool = requestPools.get(context.data)
  if (pool) await pool.end()
}
