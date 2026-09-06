import { getDb } from '../../../../lib/db.js'
import { authorizeFamilyRead } from '../../../../lib/access.js'
import { withErrorHandling, json } from '../../../../lib/http.js'

export const onRequestGet = withErrorHandling(async (context) => {
  const familyId = context.params.id
  const sql = getDb(context.env)
  const viewPassword = new URL(context.request.url).searchParams.get('vp')

  const familyRows = await sql`select id, name, visibility, view_password_hash from families where id = ${familyId}`
  const family = familyRows[0]
  if (!family) return json({ error: 'Không tìm thấy gia phả.' }, { status: 404 })

  await authorizeFamilyRead(sql, family, context.data.user, viewPassword)

  const graves = await sql`
    select id, first_name, last_name, death_date, death_date_text, birth_date, longitude, latitude, photo_url
    from persons
    where family_id = ${familyId} and is_alive = false and longitude is not null and latitude is not null
    order by death_date nulls last
  `

  return json({
    family: { id: family.id, name: family.name },
    graves: graves.map((g) => ({
      id: g.id,
      name: `${g.last_name} ${g.first_name}`.trim(),
      birthDate: g.birth_date,
      deathDate: g.death_date,
      deathDateText: g.death_date_text,
      longitude: g.longitude,
      latitude: g.latitude,
      photoUrl: g.photo_url,
    })),
  })
})
