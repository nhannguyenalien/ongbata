/** Default free 3D templates available to every user and the public landing page. */
export const PUBLIC_HERITAGE_TEMPLATES = {
  temple: {
    kind: 'temple',
    label: 'Nhà thờ tộc (3 gian)',
    slotLabel: 'Bài vị',
    slotCount: 24,
    defaultName: 'Nhà thờ tộc',
    defaultDescription: 'Từ đường 3 gian truyền thống · 24 bài vị gia tiên (Mẫu 3D miễn phí)',
  },
  'standard-plot': {
    kind: 'standard-plot',
    label: 'Khu mộ gia tộc (16 mộ)',
    slotLabel: 'Mộ số',
    slotCount: 16,
    defaultName: 'Khu mộ gia tộc',
    defaultDescription: '16 ngôi mộ · Cổng đá, sân lát đá & bia tưởng niệm dòng họ (Mẫu 3D miễn phí)',
  },
  'grand-plot': {
    kind: 'grand-plot',
    label: 'Khu lăng mộ đại tộc (32 mộ)',
    slotLabel: 'Mộ số',
    slotCount: 32,
    defaultName: 'Khu lăng mộ đại tộc',
    defaultDescription: '32 ngôi mộ · Cổng tam quan, nhà bia & 4 hàng mộ quy mô đại tộc (Mẫu 3D miễn phí)',
  },
}

/** Private custom 3D designs commissioned by nhantin41@gmail.com — never exposed to other accounts. */
export const PRIVATE_CLIENT_TEMPLATES = {
  'clan-plot': {
    kind: 'clan-plot',
    label: 'Khu mộ tộc riêng (13 mộ)',
    slotLabel: 'Mộ số',
    slotCount: 13,
    defaultName: 'Khu mộ tộc Nguyễn Hữu',
    defaultInscription: 'NGUYỄN HỮU TỘC',
    defaultDescription: 'Đệ Tam Phái · Đệ Nhị Chi · Hệ I (Thiết kế 3D riêng)',
  },
  original: {
    kind: 'original',
    label: 'Khu 44 mộ riêng',
    slotLabel: 'Mộ số',
    slotCount: 44,
    defaultName: 'Khu mộ Nguyễn Hữu Tộc',
    defaultInscription: 'NGUYỄN HỮU TỘC',
    defaultDescription: '44 ngôi mộ · Thiết kế 3D riêng theo ảnh thực tế',
  },
}

export const HERITAGE_TEMPLATES = {
  ...PUBLIC_HERITAGE_TEMPLATES,
  ...PRIVATE_CLIENT_TEMPLATES,
}

export const clanPlotModel = {
  kind: 'clan-plot',
  site: 'clan-plot',
  name: 'Khu mộ tộc Nguyễn Hữu',
  inscription: 'NGUYỄN HỮU TỘC',
  description: 'Đệ Tam Phái · Đệ Nhị Chi · Hệ I',
  slotLabel: 'Mộ số',
  slotCount: 13,
}

export const ORIGINAL_ROWS = [
  [-9.1, -7.35, -5.6, -3.85, -2.1, 0.2, 1.95, 3.7, 5.45, 7.2, 8.95],
  [-9.1, -7.35, -5.6, -3.85, -2.1, 0.2, 1.95, 3.7, 5.45, 7.2, 8.95],
  [-9.1, -7.35, -5.6, -3.85, -2.1, 0.2, 1.95, 3.7, 5.45, 7.2, 8.95],
  [-9.1, -7.35, -5.6, -3.85, -2.1, 0.2, 1.95, 3.7, 5.45, 7.2, 8.95],
]

/** Default basic 3D templates are free for every logged-in user. */
export function canViewHeritage(user) {
  return Boolean(user)
}

/** Private custom designs (`clan-plot` and `original`) belong strictly to nhantin41@gmail.com. */
export function isPrivateClientOwner(user) {
  return user?.email?.toLowerCase() === 'nhantin41@gmail.com'
}

export function isPrivateSite(site) {
  return Object.hasOwn(PRIVATE_CLIENT_TEMPLATES, site)
}

export const heritageGraveCounts = {
  temple: 24,
  'standard-plot': 16,
  'grand-plot': 32,
  'clan-plot': 13,
  original: 44,
}

export function buildHeritageModel({ site = 'temple', familyName = null }) {
  const tpl = HERITAGE_TEMPLATES[site] || PUBLIC_HERITAGE_TEMPLATES.temple
  const isCustomPrivate = isPrivateSite(tpl.kind)
  const cleanFamily = typeof familyName === 'string' && familyName.trim() ? familyName.trim() : null

  const inscription = isCustomPrivate
    ? tpl.defaultInscription
    : cleanFamily
      ? cleanFamily.toUpperCase()
      : tpl.defaultName.toUpperCase()

  const name = isCustomPrivate
    ? tpl.defaultName
    : cleanFamily
      ? `${tpl.defaultName} — ${cleanFamily}`
      : tpl.defaultName

  const model = {
    kind: tpl.kind,
    site: tpl.kind,
    name,
    inscription,
    description: tpl.defaultDescription,
    slotLabel: tpl.slotLabel,
    slotCount: tpl.slotCount,
  }
  if (tpl.kind === 'original') {
    model.rows = ORIGINAL_ROWS
  }
  return model
}
