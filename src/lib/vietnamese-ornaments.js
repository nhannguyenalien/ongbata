import * as THREE from 'three'

/**
 * High-detail procedural Vietnamese architectural 3D ornaments:
 * - Lưỡng Long Chầu Nguyệt (Two sculpted 3D Dragons flanking a Flaming Pearl on roof ridges)
 * - Đao mái Phượng Hoàng (Curved Phoenix-wing eave finials)
 * - Tượng Nghê đá / Lân chầu (Sculpted stone guardians atop gate pillars)
 * - Đèn lồng đỏ truyền thống (Hanging silk lanterns with gold caps & tassels)
 * - Ngói âm dương procedural tile texture
 */

export function createYinYangTileTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#7e2522'
  ctx.fillRect(0, 0, 256, 256)

  // Vertical curved ribs of traditional Vietnamese yin-yang clay tiles (ngói âm dương)
  const cols = 8
  const colW = 256 / cols
  for (let i = 0; i < cols; i++) {
    const x = i * colW
    const grad = ctx.createLinearGradient(x, 0, x + colW, 0)
    grad.addColorStop(0, '#4f1513')
    grad.addColorStop(0.28, '#a83630')
    grad.addColorStop(0.55, '#bd443b')
    grad.addColorStop(0.82, '#6b1d1a')
    grad.addColorStop(1, '#3e100f')
    ctx.fillStyle = grad
    ctx.fillRect(x, 0, colW, 256)
  }

  // Horizontal overlapping tile steps
  ctx.strokeStyle = 'rgba(32, 8, 7, 0.55)'
  ctx.lineWidth = 3
  for (let y = 0; y < 256; y += 32) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(256, y)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(255, 195, 160, 0.16)'
    ctx.beginPath()
    ctx.moveTo(0, y + 3)
    ctx.lineTo(256, y + 3)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(32, 8, 7, 0.55)'
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(6, 3)
  return tex
}

/**
 * Adds a sculpted 3D "Lưỡng Long Chầu Nguyệt" (Two Dragons Flanking the Flaming Pearl)
 * crest atop a temple or gate roof ridge.
 */
export function addTwinDragonsCrest(scene, x, y, z, scale = 1.0, materialOverride = null) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.scale.setScalar(scale)

  const goldMat =
    materialOverride ||
    new THREE.MeshStandardMaterial({ color: 0xd9a843, metalness: 0.52, roughness: 0.34 })
  const pearlMat = new THREE.MeshStandardMaterial({
    color: 0xffd66b,
    emissive: 0xc96b12,
    emissiveIntensity: 0.55,
    metalness: 0.35,
    roughness: 0.25,
  })
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x9b1f1f, roughness: 0.48 })

  // Central Flaming Pearl (Ngọc Minh Châu / Mặt trời lửa)
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.16, 12), crimsonMat)
  pedestal.position.set(0, 0.08, 0)
  group.add(pedestal)

  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 14), pearlMat)
  pearl.position.set(0, 0.42, 0)
  group.add(pearl)

  // Flame halo rays around the pearl
  const rayGeo = new THREE.ConeGeometry(0.045, 0.24, 6)
  for (let i = 0; i < 10; i++) {
    const angle = (i / 10) * Math.PI * 2
    const ray = new THREE.Mesh(rayGeo, goldMat)
    ray.position.set(Math.cos(angle) * 0.28, 0.42 + Math.sin(angle) * 0.28, 0)
    ray.rotation.z = angle - Math.PI / 2
    group.add(ray)
  }

  // Symmetrical S-curved 3D Dragons facing the pearl
  const finGeo = new THREE.ConeGeometry(0.055, 0.16, 5)
  const hornGeo = new THREE.ConeGeometry(0.025, 0.16, 5)

  for (const side of [-1, 1]) {
    const dragonCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.42, 0.48, 0),
      new THREE.Vector3(side * 0.62, 0.56, 0),
      new THREE.Vector3(side * 0.88, 0.30, 0),
      new THREE.Vector3(side * 1.18, 0.16, 0),
      new THREE.Vector3(side * 1.52, 0.34, 0),
      new THREE.Vector3(side * 1.82, 0.22, 0),
      new THREE.Vector3(side * 2.08, 0.44, 0),
      new THREE.Vector3(side * 2.22, 0.62, 0),
    ])

    const body = new THREE.Mesh(new THREE.TubeGeometry(dragonCurve, 28, 0.085, 8, false), goldMat)
    body.castShadow = true
    group.add(body)

    // Dorsal dragon spine fins along the curve
    for (let t = 0.12; t <= 0.88; t += 0.11) {
      const pt = dragonCurve.getPoint(t)
      const fin = new THREE.Mesh(finGeo, crimsonMat)
      fin.position.set(pt.x, pt.y + 0.09, pt.z)
      fin.rotation.z = side * -0.25
      group.add(fin)
    }

    // Dragon head (facing inward toward the pearl)
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.18), goldMat)
    head.position.set(side * 0.42, 0.52, 0)
    group.add(head)

    // Snout & open jaw
    const snout = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.14), goldMat)
    snout.position.set(side * 0.31, 0.50, 0)
    group.add(snout)

    // Twin curved dragon horns
    for (const hz of [-0.06, 0.06]) {
      const horn = new THREE.Mesh(hornGeo, crimsonMat)
      horn.position.set(side * 0.49, 0.65, hz)
      horn.rotation.z = side * -0.45
      group.add(horn)
    }

    // Curled cloud tail finial
    const tailBulb = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), crimsonMat)
    tailBulb.position.set(side * 2.22, 0.64, 0)
    group.add(tailBulb)
  }

  scene.add(group)
  return group
}

/**
 * Adds sweeping curved Vietnamese phoenix-wing eave finials (Đao mái Phượng Hoàng)
 * at both left and right corners of a roof ridge or eave.
 */
export function addPhoenixEaves(scene, x, y, z, halfWidth, scale = 1.0) {
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a843, metalness: 0.48, roughness: 0.36 })
  const redMat = new THREE.MeshStandardMaterial({ color: 0x9b2420, roughness: 0.55 })

  for (const side of [-1, 1]) {
    const cx = x + side * halfWidth
    const sweep = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx - side * 0.55 * scale, y, z),
      new THREE.Vector3(cx, y + 0.12 * scale, z),
      new THREE.Vector3(cx + side * 0.42 * scale, y + 0.42 * scale, z),
      new THREE.Vector3(cx + side * 0.52 * scale, y + 0.82 * scale, z),
      new THREE.Vector3(cx + side * 0.28 * scale, y + 0.98 * scale, z),
    ])
    const mainWing = new THREE.Mesh(new THREE.TubeGeometry(sweep, 20, 0.065 * scale, 7, false), goldMat)
    mainWing.castShadow = true
    scene.add(mainWing)

    const innerPlume = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cx - side * 0.2 * scale, y + 0.14 * scale, z),
      new THREE.Vector3(cx + side * 0.2 * scale, y + 0.45 * scale, z),
      new THREE.Vector3(cx + side * 0.08 * scale, y + 0.78 * scale, z),
    ])
    const plume = new THREE.Mesh(new THREE.TubeGeometry(innerPlume, 14, 0.045 * scale, 6, false), redMat)
    scene.add(plume)
  }
}

/**
 * Adds a sculpted stone Nghê / Kỳ Lân guardian statue on top of a gate pillar.
 */
export function addStoneGuardian(scene, x, y, z, facingSign = 1, scale = 1.0) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.scale.setScalar(scale)

  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9b9586, roughness: 0.82 })
  const accentMat = new THREE.MeshStandardMaterial({ color: 0xcab88c, roughness: 0.7 })

  // Lotus pedestal (Đài sen)
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.14, 12), accentMat)
  base.position.set(0, 0.07, 0)
  group.add(base)

  // Seated body
  const torso = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), stoneMat)
  torso.scale.set(0.95, 1.15, 1.05)
  torso.position.set(0, 0.34, 0)
  torso.castShadow = true
  group.add(torso)

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), stoneMat)
  head.position.set(0, 0.62, facingSign * 0.06)
  head.castShadow = true
  group.add(head)

  // Curled mane beads around the head
  const beadGeo = new THREE.SphereGeometry(0.055, 8, 6)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const bead = new THREE.Mesh(beadGeo, accentMat)
    bead.position.set(Math.cos(a) * 0.17, 0.62 + Math.sin(a) * 0.14, facingSign * 0.04)
    group.add(bead)
  }

  // Front paws
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.26, 8), stoneMat)
    leg.position.set(side * 0.12, 0.26, facingSign * 0.14)
    group.add(leg)
  }

  // Raised curled tail
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.24, -facingSign * 0.18),
    new THREE.Vector3(0, 0.42, -facingSign * 0.28),
    new THREE.Vector3(0, 0.56, -facingSign * 0.20),
  ])
  group.add(new THREE.Mesh(new THREE.TubeGeometry(tailCurve, 12, 0.04, 6, false), accentMat))

  scene.add(group)
  return group
}

/**
 * Adds a traditional Vietnamese hanging red silk lantern (Đèn lồng đỏ) with gold caps.
 */
export function addHangingLantern(scene, x, y, z, scale = 1.0) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.scale.setScalar(scale)

  const silkMat = new THREE.MeshStandardMaterial({
    color: 0xb81c1c,
    emissive: 0x7c1208,
    emissiveIntensity: 0.45,
    roughness: 0.5,
  })
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xe0b248, metalness: 0.5, roughness: 0.35 })

  // Hanging cord
  const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), goldMat)
  cord.position.set(0, 0.18, 0)
  group.add(cord)

  // Lantern globe
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), silkMat)
  body.scale.set(1.0, 1.18, 1.0)
  body.position.set(0, -0.2, 0)
  group.add(body)

  // Top & bottom golden caps
  const capGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.06, 12)
  const topCap = new THREE.Mesh(capGeo, goldMat)
  topCap.position.set(0, 0.04, 0)
  const botCap = new THREE.Mesh(capGeo, goldMat)
  botCap.position.set(0, -0.44, 0)
  group.add(topCap, botCap)

  // Hanging gold tassel
  const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.22, 8), goldMat)
  tassel.rotation.x = Math.PI
  tassel.position.set(0, -0.58, 0)
  group.add(tassel)

  scene.add(group)
  return group
}

/**
 * Hue Imperial Palace Glazed Tile Texture (Ngói Hoàng Lưu Ly vàng hoàng gia / Ngói Lưu Ly đỏ).
 */
export function createHueGlazedTileTexture(variant = 'gold') {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  const isGold = variant === 'gold'
  const palette = isGold
    ? ['#7a4d0e', '#c98e1f', '#f0bd42', '#9e6814', '#5c3808']
    : ['#531413', '#9e2823', '#c83e35', '#761b18', '#3c0c0b']

  ctx.fillStyle = palette[0]
  ctx.fillRect(0, 0, 256, 256)

  const cols = 8
  const colW = 256 / cols
  for (let i = 0; i < cols; i++) {
    const x = i * colW
    const grad = ctx.createLinearGradient(x, 0, x + colW, 0)
    grad.addColorStop(0, palette[4])
    grad.addColorStop(0.28, palette[1])
    grad.addColorStop(0.54, palette[2])
    grad.addColorStop(0.82, palette[3])
    grad.addColorStop(1, palette[4])
    ctx.fillStyle = grad
    ctx.fillRect(x, 0, colW, 256)
  }

  for (let y = 0; y < 256; y += 28) {
    ctx.strokeStyle = 'rgba(38, 16, 4, 0.5)'
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(256, y)
    ctx.stroke()

    ctx.strokeStyle = isGold ? 'rgba(255, 245, 200, 0.35)' : 'rgba(255, 210, 180, 0.22)'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(0, y + 3)
    ctx.lineTo(256, y + 3)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(7, 3.5)
  return tex
}

/**
 * Hue Imperial Dragon Stairway Balustrade (Bậc thềm Rồng đá chầu hai bên bậc tam cấp).
 */
export function addDragonStairRail(scene, x, zFront, zBack, yBottom, yTop) {
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb4, roughness: 0.78 })
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd6a642, metalness: 0.45, roughness: 0.36 })

  // Sloped stone cheek wall
  const len = Math.hypot(zFront - zBack, yTop - yBottom)
  const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.48, len), stoneMat)
  cheek.position.set(x, (yBottom + yTop) / 2 + 0.16, (zFront + zBack) / 2)
  cheek.rotation.x = Math.atan2(yTop - yBottom, zFront - zBack)
  cheek.castShadow = true
  scene.add(cheek)

  // Sculpted undulating golden-stone dragon spine descending the balustrade
  const midZ = (zFront + zBack) / 2
  const midY = (yBottom + yTop) / 2
  const spine = new THREE.CatmullRomCurve3([
    new THREE.Vector3(x, yTop + 0.48, zBack + 0.1),
    new THREE.Vector3(x, midY + 0.56, midZ - 0.25),
    new THREE.Vector3(x, midY + 0.38, midZ + 0.25),
    new THREE.Vector3(x, yBottom + 0.54, zFront - 0.15),
    new THREE.Vector3(x, yBottom + 0.42, zFront + 0.18),
  ])
  const dragonBody = new THREE.Mesh(new THREE.TubeGeometry(spine, 24, 0.11, 8, false), goldMat)
  dragonBody.castShadow = true
  scene.add(dragonBody)

  // Dragon head at the bottom of the stairs looking forward
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.32), goldMat)
  head.position.set(x, yBottom + 0.44, zFront + 0.22)
  head.castShadow = true
  scene.add(head)

  const pearl = new THREE.Mesh(
    new THREE.SphereGeometry(0.08, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xffe082, emissive: 0xa65a10, emissiveIntensity: 0.4 })
  )
  pearl.position.set(x, yBottom + 0.44, zFront + 0.42)
  scene.add(pearl)
}

/**
 * Hue Imperial Carved Openwork Stone Balustrade (Lan can đá Cung Đình Huế).
 */
export function addHueBalustrade(scene, xStart, xEnd, z, yBase) {
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0xe3d8be, roughness: 0.8 })
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xcfa043, metalness: 0.35, roughness: 0.45 })
  const width = Math.abs(xEnd - xStart)
  const midX = (xStart + xEnd) / 2

  // Bottom plinth & top handrail
  const bottom = new THREE.Mesh(new THREE.BoxGeometry(width, 0.12, 0.22), stoneMat)
  bottom.position.set(midX, yBase + 0.06, z)
  const top = new THREE.Mesh(new THREE.BoxGeometry(width, 0.1, 0.24), stoneMat)
  top.position.set(midX, yBase + 0.62, z)
  scene.add(bottom, top)

  // Openwork balusters + lotus-capped posts
  const steps = Math.max(2, Math.round(width / 0.55))
  for (let i = 0; i <= steps; i++) {
    const px = xStart + (xEnd - xStart) * (i / steps)
    const isPost = i === 0 || i === steps || i % 3 === 0
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(isPost ? 0.18 : 0.08, isPost ? 0.72 : 0.48, isPost ? 0.2 : 0.1),
      stoneMat
    )
    post.position.set(px, yBase + (isPost ? 0.36 : 0.34), z)
    scene.add(post)
    if (isPost) {
      const lotus = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), goldMat)
      lotus.scale.set(1, 1.25, 1)
      lotus.position.set(px, yBase + 0.78, z)
      scene.add(lotus)
    }
  }
}

/**
 * Hue Imperial Half-Moon Lotus Pond & Arched Stone Bridge (Hồ Bán Nguyệt & Cầu Đá Cung Đình).
 */
export function addHueLotusPond(scene, x, z, width = 8.4, depth = 3.2) {
  const rimMat = new THREE.MeshStandardMaterial({ color: 0xd9ceb5, roughness: 0.82 })
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x2a6f6b,
    roughness: 0.18,
    metalness: 0.25,
  })
  const padMat = new THREE.MeshStandardMaterial({ color: 0x3b7a44, roughness: 0.75 })
  const bloomMat = new THREE.MeshStandardMaterial({ color: 0xf48fb1, roughness: 0.55 })

  // Stone rim frame
  const rim = new THREE.Mesh(new THREE.BoxGeometry(width + 0.5, 0.18, depth + 0.5), rimMat)
  rim.position.set(x, -0.02, z)
  scene.add(rim)

  // Water surface
  const water = new THREE.Mesh(new THREE.BoxGeometry(width, 0.08, depth), waterMat)
  water.position.set(x, 0.04, z)
  scene.add(water)

  // Floating lotus pads & pink blooms on left & right halves
  const padGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.02, 14)
  const bloomGeo = new THREE.ConeGeometry(0.11, 0.16, 7)
  for (const side of [-1, 1]) {
    for (const [dx, dz, hasBloom] of [
      [1.8, -0.7, true], [2.4, 0.4, false], [3.1, -0.2, true], [2.8, 0.85, false], [1.9, 0.7, true],
    ]) {
      const pad = new THREE.Mesh(padGeo, padMat)
      pad.position.set(x + side * dx, 0.09, z + dz)
      scene.add(pad)
      if (hasBloom) {
        const bloom = new THREE.Mesh(bloomGeo, bloomMat)
        bloom.position.set(x + side * dx, 0.17, z + dz)
        scene.add(bloom)
      }
    }
  }

  // Central stone bridge spanning the pond
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, depth + 0.6), rimMat)
  bridge.position.set(x, 0.08, z)
  bridge.receiveShadow = true
  scene.add(bridge)

  // Mini Hue stone rails on bridge sides
  for (const side of [-1, 1]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, depth + 0.4), rimMat)
    rail.position.set(x + side * 1.25, 0.34, z)
    scene.add(rail)
  }
}

/**
 * Hue Imperial Lacquer & Gold Couplet Plaque (Câu đối sơn son thếp vàng).
 */
export function addImperialCouplet(scene, chars, x, y, z, width = 0.34, height = 2.65) {
  const canvas = document.createElement('canvas')
  canvas.width = 160
  canvas.height = 768
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#7e1414'
  ctx.fillRect(0, 0, 160, 768)
  ctx.strokeStyle = '#e5bd5c'
  ctx.lineWidth = 10
  ctx.strokeRect(8, 8, 144, 752)
  ctx.lineWidth = 3
  ctx.strokeRect(18, 18, 124, 732)
  ctx.fillStyle = '#f8d878'
  ctx.font = 'bold 46px Georgia'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const step = 640 / Math.max(1, chars.length)
  chars.forEach((word, idx) => {
    ctx.fillText(word, 80, 78 + idx * step, 114)
  })
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0.2 })
  )
  mesh.position.set(x, y, z)
  scene.add(mesh)
  return mesh
}

/**
 * Gilded Imperial Openwork Valance (Cửa võng sơn son thếp vàng) hanging in the temple hall.
 */
export function addGildedValance(scene, x, y, z, width = 4.2, height = 0.85) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 160
  const ctx = canvas.getContext('2d')
  ctx.clearRect(0, 0, 512, 160)

  // Arched crimson & gold carved curtain silhouette
  ctx.fillStyle = '#8b1616'
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(512, 0)
  ctx.lineTo(512, 150)
  ctx.quadraticCurveTo(420, 145, 380, 78)
  ctx.quadraticCurveTo(256, 35, 132, 78)
  ctx.quadraticCurveTo(92, 145, 0, 150)
  ctx.closePath()
  ctx.fill()

  ctx.strokeStyle = '#f0c659'
  ctx.lineWidth = 8
  ctx.stroke()

  // Decorative gold filigree scrolls
  ctx.fillStyle = '#f5d273'
  for (let i = 36; i < 490; i += 44) {
    ctx.beginPath()
    ctx.arc(i, 26, 8, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshStandardMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, roughness: 0.4, metalness: 0.3 })
  )
  mesh.position.set(x, y, z)
  scene.add(mesh)
  return mesh
}

/**
 * Procedural Bat Trang terracotta courtyard brick paving texture (Gạch Bát Tràng cổ).
 */
export function createBatTrangPavingTexture(repeatX = 12, repeatY = 14) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#6f4232'
  ctx.fillRect(0, 0, 256, 256)

  const tiles = 4
  const step = 256 / tiles
  for (let row = 0; row < tiles; row++) {
    for (let col = 0; col < tiles; col++) {
      const shade = ((row * 7 + col * 13) % 5) * 6 - 12
      const r = Math.min(255, Math.max(0, 158 + shade))
      const g = Math.min(255, Math.max(0, 78 + Math.round(shade * 0.6)))
      const b = Math.min(255, Math.max(0, 56 + Math.round(shade * 0.4)))
      ctx.fillStyle = `rgb(${r},${g},${b})`
      ctx.fillRect(col * step + 2, row * step + 2, step - 4, step - 4)

      // Subtle bevel highlight
      ctx.strokeStyle = 'rgba(255, 224, 195, 0.16)'
      ctx.lineWidth = 1.5
      ctx.strokeRect(col * step + 3, row * step + 3, step - 6, step - 6)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  return tex
}

/**
 * Procedural weathered Hue Imperial yellow lime-plaster wall texture (Tường vàng Cung Đình Huế).
 */
export function createHueWallTexture(repeatX = 4, repeatY = 1) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  const grad = ctx.createLinearGradient(0, 0, 0, 256)
  grad.addColorStop(0, '#f3df9e')
  grad.addColorStop(0.75, '#e8cf84')
  grad.addColorStop(1, '#cbb16a')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 256, 256)

  // Subtle lime plaster grain
  for (let i = 0; i < 420; i++) {
    const x = (i * 53) % 256
    const y = (i * 97) % 256
    ctx.fillStyle = i % 2 ? 'rgba(130, 95, 42, 0.07)' : 'rgba(255, 248, 220, 0.1)'
    ctx.fillRect(x, y, 4 + (i % 6), 3 + (i % 5))
  }

  // Subtle crimson-gold imperial trim band near top
  ctx.fillStyle = 'rgba(148, 32, 26, 0.55)'
  ctx.fillRect(0, 14, 256, 8)
  ctx.fillStyle = 'rgba(225, 180, 74, 0.7)'
  ctx.fillRect(0, 22, 256, 4)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  return tex
}

/**
 * Procedural carved Ninh Binh / Thanh Hoa blue-grey stone paving texture (Đá thanh lát lối đi).
 */
export function createHueStoneTexture(repeatX = 2, repeatY = 10) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  ctx.fillStyle = '#aba496'
  ctx.fillRect(0, 0, 256, 256)

  for (let r = 0; r < 4; r++) {
    const y = r * 64
    const offset = (r % 2) * 64
    for (let c = -1; c < 3; c++) {
      const x = c * 128 + offset
      const delta = ((r * 5 + c * 11 + 10) % 5) * 4 - 8
      ctx.fillStyle = `rgb(${216 + delta},${208 + delta},${192 + delta})`
      ctx.fillRect(x + 2, y + 2, 124, 60)
    }
  }

  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(70, 66, 58, 0.08)' : 'rgba(255, 252, 240, 0.08)'
    ctx.fillRect((i * 71) % 256, (i * 37) % 256, 3, 3)
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  return tex
}

/**
 * Adds a glazed blue-and-white ceramic pot with blooming Golden Apricot / Chrysanthemum
 * (Chậu Mai Vàng / Cúc Hoàng Kim Cung Đình).
 */
export function addImperialFlowerPot(scene, x, y, z, scale = 1.0) {
  const group = new THREE.Group()
  group.position.set(x, y, z)
  group.scale.setScalar(scale)

  const potMat = new THREE.MeshStandardMaterial({ color: 0xeaf0f6, roughness: 0.3, metalness: 0.1 })
  const blueRim = new THREE.MeshStandardMaterial({ color: 0x264b7c, roughness: 0.35 })
  const soilMat = new THREE.MeshStandardMaterial({ color: 0x3f2f22, roughness: 0.95 })
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d5e34, roughness: 0.8 })
  const blossomMat = new THREE.MeshStandardMaterial({
    color: 0xf9c832,
    emissive: 0x6b4506,
    emissiveIntensity: 0.2,
    roughness: 0.55,
  })

  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.25, 0.44, 16), potMat)
  pot.position.set(0, 0.22, 0)
  pot.castShadow = true
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 18), blueRim)
  rim.rotation.x = Math.PI / 2
  rim.position.set(0, 0.43, 0)
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.325, 0.305, 0.08, 16), blueRim)
  band.position.set(0, 0.24, 0)
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 14), soilMat)
  soil.position.set(0, 0.42, 0)
  group.add(pot, rim, band, soil)

  const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 1), leafMat)
  bush.scale.set(1.15, 0.95, 1.15)
  bush.position.set(0, 0.7, 0)
  bush.castShadow = true
  group.add(bush)

  const bloomGeo = new THREE.SphereGeometry(0.065, 8, 6)
  for (let i = 0; i < 16; i++) {
    const a = i * 2.39996
    const r = 0.12 + (i % 4) * 0.075
    const h = 0.62 + (i % 5) * 0.08
    const b = new THREE.Mesh(bloomGeo, blossomMat)
    b.position.set(Math.cos(a) * r, h, Math.sin(a) * r)
    group.add(b)
  }

  scene.add(group)
  return group
}

/**
 * Adds a pair of brass altar candlesticks with glowing amber flames (Đôi chân đèn đồng & nến thờ)
 * plus lotus flower vases (Lộc bình hoa sen) on an altar.
 */
export function addAltarSacredSet(scene, x, y, z, halfSpan = 1.6) {
  const brass = new THREE.MeshStandardMaterial({ color: 0xd9a843, metalness: 0.65, roughness: 0.28 })
  const candleWax = new THREE.MeshStandardMaterial({ color: 0xb81d18, roughness: 0.45 })
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffe680 })
  const vaseMat = new THREE.MeshStandardMaterial({ color: 0x2a5485, roughness: 0.28, metalness: 0.15 })
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xf48fb1, roughness: 0.5 })
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x2f6338, roughness: 0.75 })

  for (const side of [-1, 1]) {
    // Brass candlestick + glowing flame
    const cx = x + side * (halfSpan * 0.55)
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 0.08, 12), brass)
    base.position.set(cx, y + 0.04, z)
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.28, 10), brass)
    stem.position.set(cx, y + 0.2, z)
    const candle = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 10), candleWax)
    candle.position.set(cx, y + 0.42, z)
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.09, 8), flameMat)
    flame.position.set(cx, y + 0.58, z)
    scene.add(base, stem, candle, flame)

    // Porcelain lotus vase on outer edge
    const vx = x + side * halfSpan
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.34, 14), vaseMat)
    vase.position.set(vx, y + 0.17, z - 0.08)
    const lotusStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 6), stemMat)
    lotusStem.position.set(vx, y + 0.44, z - 0.08)
    const lotus = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.13, 8), lotusMat)
    lotus.position.set(vx, y + 0.62, z - 0.08)
    scene.add(vase, lotusStem, lotus)
  }
}

/**
 * Adds soft misty Hue mountain silhouettes (Núi Ngự Bình & đồi thông mờ sương) around the far horizon.
 */
export function addDistantMountains(scene) {
  const matFar = new THREE.MeshStandardMaterial({ color: 0x6f8479, roughness: 1 })
  const matNear = new THREE.MeshStandardMaterial({ color: 0x58715c, roughness: 0.96 })
  const peaks = [
    [-44, -46, 18, 22, matFar],
    [-16, -54, 24, 28, matFar],
    [18, -52, 22, 26, matFar],
    [46, -42, 19, 24, matFar],
    [-50, -14, 15, 22, matNear],
    [50, -10, 16, 22, matNear],
    [-38, -32, 11, 18, matNear],
    [36, -34, 12, 18, matNear],
  ]
  for (const [x, z, h, r, mat] of peaks) {
    const hill = new THREE.Mesh(new THREE.ConeGeometry(r, h, 9), mat)
    hill.position.set(x, h * 0.42 - 0.8, z)
    hill.scale.set(1.5, 1, 1.15)
    scene.add(hill)
  }
}
