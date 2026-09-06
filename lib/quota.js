import { HttpError } from './http.js'

/** Family/person caps always follow the tree owner's plan, not the acting collaborator's. */
async function getOwnerPlan(sql, familyId) {
  const rows = await sql`
    select pl.id, pl.name, pl.max_families, pl.max_persons_per_family
    from families f
    join users u on u.id = f.owner_user_id
    join plans pl on pl.id = u.plan_id
    where f.id = ${familyId}
  `
  if (rows.length === 0) throw new HttpError('Không tìm thấy gia phả.', 404)
  return rows[0]
}

export async function assertFamilyQuota(sql, ownerUserId) {
  const rows = await sql`
    select pl.max_families
    from users u
    join plans pl on pl.id = u.plan_id
    where u.id = ${ownerUserId}
  `
  const maxFamilies = rows[0]?.max_families ?? 1

  const countRows = await sql`select count(*)::int as count from families where owner_user_id = ${ownerUserId}`
  if (countRows[0].count >= maxFamilies) {
    throw new HttpError(
      `Bạn đã đạt giới hạn ${maxFamilies} gia phả của gói hiện tại. Nâng cấp để tạo thêm.`,
      402
    )
  }
}

export async function assertPersonQuota(sql, familyId, additionalCount = 1) {
  const plan = await getOwnerPlan(sql, familyId)
  const countRows = await sql`select count(*)::int as count from persons where family_id = ${familyId}`
  if (countRows[0].count + additionalCount > plan.max_persons_per_family) {
    throw new HttpError(
      `Gia phả này đã đạt giới hạn ${plan.max_persons_per_family} người của gói "${plan.name}". Nâng cấp để thêm người.`,
      402
    )
  }
}
