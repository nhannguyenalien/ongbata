import { HttpError } from './http.js'

const PLAN_LIMIT_FLOORS = {
  free: { maxFamilies: 2, maxPersonsPerFamily: 150 },
  premium: { maxFamilies: 10, maxPersonsPerFamily: null }, // null = unlimited
}

function resolveEffectiveLimits(plan) {
  const floor = PLAN_LIMIT_FLOORS[plan?.id]
  if (!floor) {
    return {
      maxFamilies: plan?.max_families ?? 2,
      maxPersonsPerFamily:
        plan?.max_persons_per_family >= 100000 ? null : (plan?.max_persons_per_family ?? 150),
    }
  }
  return {
    maxFamilies: Math.max(plan?.max_families ?? 0, floor.maxFamilies),
    maxPersonsPerFamily:
      floor.maxPersonsPerFamily === null || plan?.max_persons_per_family >= 100000
        ? null
        : Math.max(plan?.max_persons_per_family ?? 0, floor.maxPersonsPerFamily),
  }
}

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
    select pl.id, pl.max_families, pl.max_persons_per_family
    from users u
    join plans pl on pl.id = u.plan_id
    where u.id = ${ownerUserId}
  `
  const { maxFamilies } = resolveEffectiveLimits(rows[0] || { id: 'free' })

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
  const { maxPersonsPerFamily } = resolveEffectiveLimits(plan)
  if (maxPersonsPerFamily === null) return // Unlimited for Premium

  const countRows = await sql`select count(*)::int as count from persons where family_id = ${familyId}`
  if (countRows[0].count + additionalCount > maxPersonsPerFamily) {
    throw new HttpError(
      `Gia phả này đã đạt giới hạn ${maxPersonsPerFamily} người của gói "${plan.name}". Nâng cấp để không giới hạn thành viên.`,
      402
    )
  }
}
