import * as THREE from 'three'
import {
  addAltarSacredSet,
  addDistantMountains,
  addDragonStairRail,
  addGildedValance,
  addHangingLantern,
  addHueBalustrade,
  addHueLotusPond,
  addImperialCouplet,
  addImperialFlowerPot,
  addPhoenixEaves,
  addStoneGuardian,
  addTwinDragonsCrest,
  createBatTrangPavingTexture,
  createHueGlazedTileTexture,
  createHueWallTexture,
} from './vietnamese-ornaments.js'

export const templeViews = {
  overview: { position: [13.5, 10.2, 18.8], target: [0, 2.4, -2.5] },
  gate: { position: [0.8, 2.7, 16.0], target: [0, 2.3, 1.5] },
  graves: { position: [0.0, 3.35, 1.8], target: [0, 2.95, -7.8] },
  screen: { position: [0.0, 3.15, -1.8], target: [0, 3.0, -7.9] },
}

/**
 * Smooth ground elevation for walking up the Hue Imperial dragon stairs onto the temple hall floor.
 */
export function getTempleGroundY(x, z) {
  if (z > 2.55) return 0.02
  if (z <= 0.65 && Math.abs(x) <= 8.4) return 0.8
  if (Math.abs(x) <= 2.95) {
    // Linear ramp across the 3 stone steps from z=2.55 (y=0.02) to z=0.65 (y=0.80)
    const t = THREE.MathUtils.clamp((2.55 - z) / (2.55 - 0.65), 0, 1)
    return 0.02 + t * 0.78
  }
  return 0.02
}

/**
 * Hue Imperial Palace style 3-Bay Ancestral Temple (Nhà thờ tộc kiểu Cung Đình Huế):
 * - Imperial glazed yellow roof tiles (Ngói Hoàng Lưu Ly) + Lưỡng Long Chầu Nguyệt + Đao mái Phượng Hoàng
 * - Crimson lacquer & gold pillars, Cửa võng sơn son thếp vàng, Câu đối chữ vàng
 * - Dragon stone stairway (Bậc tam cấp Rồng đá) + Hue carved stone balustrades
 * - Half-moon lotus pond & stone bridge in the courtyard
 * - 24 clickable 3D ancestral tablets (bài vị) across 3 gilded altars
 */
export function buildTemple({
  scene, box, place, sign, molding, roof, urn, reliefPanel, stone, trim, earth,
  tile, bronze, obstacles, grass, plaques, urnTargets, inscription, slotCount = 24,
}) {
  const terracotta = new THREE.MeshStandardMaterial({
    map: createBatTrangPavingTexture(14, 16),
    roughness: 0.88,
  })
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x452216, roughness: 0.62 })
  const lacquerRed = new THREE.MeshStandardMaterial({ color: 0x941a1a, roughness: 0.38, metalness: 0.12 })
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xdfb04a, metalness: 0.55, roughness: 0.3 })
  const imperialWall = new THREE.MeshStandardMaterial({
    map: createHueWallTexture(5, 1),
    roughness: 0.85,
  })
  const imperialRoof = new THREE.MeshStandardMaterial({
    map: createHueGlazedTileTexture('gold'),
    roughness: 0.38,
    metalness: 0.22,
  })
  const redTile = new THREE.MeshStandardMaterial({
    map: createHueGlazedTileTexture('crimson'),
    roughness: 0.5,
  })

  // Misty Hue mountain horizon backdrop (Núi Ngự Bình & đồi thông)
  addDistantMountains(scene)

  // Warm sacred golden lighting inside the ancestral hall so the Confucian altar, Hoành Phi & Bài Vị are clearly lit
  const hallGlowCenter = new THREE.PointLight(0xffd488, 5.2, 18, 1.4)
  hallGlowCenter.position.set(0, 4.4, -5.6)
  const hallGlowLeft = new THREE.PointLight(0xffc978, 2.6, 13, 1.6)
  hallGlowLeft.position.set(-4.2, 4.2, -5.8)
  const hallGlowRight = new THREE.PointLight(0xffc978, 2.6, 13, 1.6)
  hallGlowRight.position.set(4.2, 4.2, -5.8)
  const hallGlowFront = new THREE.PointLight(0xffb86c, 2.6, 12, 1.6)
  hallGlowFront.position.set(0, 4.1, 0.4)
  scene.add(hallGlowCenter, hallGlowLeft, hallGlowRight, hallGlowFront)

  // Courtyard paving (gạch Bát Tràng đỏ) + outer perimeter
  box(24, 0.34, 30, 0, -0.22, 1.5, terracotta, false)
  box(26, 0.24, 32, 0, -0.34, 1.5, earth, false)

  // Hue Imperial yellow perimeter walls with crimson glazed tile coping
  for (const side of [-1, 1]) {
    const x = side * 11.4
    box(0.38, 1.2, 25.6, x, 0.6, 1.0, imperialWall)
    box(0.54, 0.14, 25.8, x, 1.26, 1.0, redTile)
    obstacles.push([x - 0.3, x + 0.3, -11.8, 13.8])
  }

  // Front Hue Imperial Gate Pillars (Trụ biểu Cung Đình có tượng Nghê đá & phù điêu Rồng Mây)
  for (const side of [-1, 1]) {
    const px = side * 3.15
    box(1.04, 0.3, 1.04, px, 0.15, 13.2, stone)
    box(0.76, 4.35, 0.76, px, 2.32, 13.2, imperialWall)
    box(0.94, 0.18, 0.94, px, 4.55, 13.2, goldTrim)
    reliefPanel('/heritage-textures/dragon-pillar-relief.jpg', 0.6, 3.3, px, 2.32, 13.59)
    addStoneGuardian(scene, px, 4.64, 13.2, 1, 1.12)
    obstacles.push([px - 0.55, px + 0.55, 12.65, 13.75])

    // Front imperial wing walls
    const wx = side * 7.3
    box(7.3, 1.15, 0.38, wx, 0.58, 13.2, imperialWall)
    box(7.5, 0.14, 0.52, wx, 1.22, 13.2, redTile)
    obstacles.push([wx - 3.65, wx + 3.65, 12.9, 13.5])
  }

  // Hue Half-Moon Lotus Pond & Arched Stone Bridge in forecourt
  addHueLotusPond(scene, 0, 9.2, 8.6, 3.0)
  // Keep walker on the central stone bridge over the pond
  obstacles.push([-4.6, -1.35, 7.6, 10.8])
  obstacles.push([1.35, 4.6, 7.6, 10.8])

  // Courtyard Imperial Bronze Incense Urn (Lư hương đồng giữa sân chầu)
  urn(5.3)

  // Raised Stone Podium (Nền điện Cung Đình cao 0.78m)
  box(16.8, 0.78, 11.8, 0, 0.39, -4.6, stone)
  box(17.1, 0.1, 12.1, 0, 0.8, -4.6, trim)

  // Hue Carved Stone Balustrades flanking the front of the raised veranda
  addHueBalustrade(scene, -8.2, -3.15, 1.25, 0.84)
  addHueBalustrade(scene, 3.15, 8.2, 1.25, 0.84)
  // Block walking directly through the podium edges outside the central dragon stairway
  obstacles.push([-8.5, -2.95, 0.95, 1.55])
  obstacles.push([2.95, 8.5, 0.95, 1.55])

  // 3-Step Imperial Staircase (Bậc tam cấp đá) + Twin Sculpted Dragon Balustrades
  box(5.6, 0.24, 0.68, 0, 0.12, 2.25, stone)
  box(5.6, 0.48, 0.68, 0, 0.24, 1.62, stone)
  box(5.6, 0.72, 0.68, 0, 0.36, 0.99, stone)
  for (const side of [-1, 1]) {
    addDragonStairRail(scene, side * 2.95, 2.45, 0.85, 0.02, 0.8)
    obstacles.push([side * 2.95 - 0.25, side * 2.95 + 0.25, 0.8, 2.6])
    // Glazed porcelain pots of Golden Apricot / Chrysanthemum flanking stairs & gate
    addImperialFlowerPot(scene, side * 3.8, 0, 2.6, 1.15)
    addImperialFlowerPot(scene, side * 4.3, 0, 12.2, 1.1)
  }

  // Imperial Yellow Back & Side Walls of the 3-bay temple hall (open front)
  box(15.8, 4.5, 0.46, 0, 3.05, -9.85, imperialWall)
  obstacles.push([-7.9, 7.9, -10.1, -9.5])
  for (const side of [-1, 1]) {
    const sx = side * 7.7
    box(0.46, 4.5, 10.2, sx, 3.05, -4.85, imperialWall)
    obstacles.push([sx - 0.3, sx + 0.3, -9.9, 0.3])
  }

  // Crimson Lacquer & Gold Imperial Pillars (Cột sơn son thếp vàng trên tảng đá sen)
  const colGeo = new THREE.CylinderGeometry(0.21, 0.24, 4.5, 18)
  const goldBandGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.14, 18)
  for (const z of [-0.4, -4.4]) {
    for (const x of [-6.4, -2.2, 2.2, 6.4]) {
      place(colGeo, lacquerRed, x, 3.08, z)
      place(new THREE.CylinderGeometry(0.34, 0.38, 0.22, 18), stone, x, 0.94, z)
      place(goldBandGeo, goldTrim, x, 1.2, z)
      place(goldBandGeo, goldTrim, x, 5.1, z)
      obstacles.push([x - 0.32, x + 0.32, z - 0.32, z + 0.32])
    }
  }

  // Imperial Couplets on the 2 central front columns (Câu đối sơn son thếp vàng)
  addImperialCouplet(scene, ['TỔ', 'CÔNG', 'TÔNG', 'ĐỨC', 'THIÊN', 'NIÊN', 'THỊNH'], -2.2, 3.1, -0.14)
  addImperialCouplet(scene, ['TỬ', 'HIẾU', 'TÔN', 'HIỀN', 'VẠN', 'ĐẠI', 'VINH'], 2.2, 3.1, -0.14)

  // Gilded Imperial Valances (Cửa võng sơn son thếp vàng) across the 3 bays
  addGildedValance(scene, 0, 4.6, -0.45, 4.1, 0.92)
  addGildedValance(scene, -4.3, 4.65, -0.45, 3.8, 0.82)
  addGildedValance(scene, 4.3, 4.65, -0.45, 3.8, 0.82)

  // Top tie beams (Xà ngang sơn son thếp vàng)
  box(15.4, 0.36, 0.36, 0, 5.25, -0.4, lacquerRed)
  box(15.4, 0.08, 0.38, 0, 5.05, -0.4, goldTrim)
  box(15.4, 0.36, 0.36, 0, 5.25, -4.4, lacquerRed)

  // Two-Tier Hue Imperial Glazed Yellow Roof (Mái trùng thiềm điệp ốc Ngói Hoàng Lưu Ly)
  for (const side of [-1, 1]) {
    const lowerSlope = box(17.8, 0.24, 6.7, 0, 6.1, -4.8 + side * 2.95, imperialRoof)
    lowerSlope.rotation.x = side * 0.36
  }
  // Upper imperial pavilion tier
  box(13.2, 0.72, 3.4, 0, 7.12, -4.8, lacquerRed)
  for (const side of [-1, 1]) {
    const upperSlope = box(13.8, 0.2, 2.7, 0, 7.82, -4.8 + side * 1.15, imperialRoof)
    upperSlope.rotation.x = side * 0.34
  }
  box(13.8, 0.26, 0.42, 0, 8.35, -4.8, goldTrim)

  // Grand Sculpted 3D Lưỡng Long Chầu Nguyệt + Phoenix Eaves on all tiers
  addTwinDragonsCrest(scene, 0, 8.5, -4.8, 1.65)
  addPhoenixEaves(scene, 0, 8.28, -4.8, 6.7, 1.32)
  addPhoenixEaves(scene, 0, 5.28, 1.2, 8.6, 1.25)
  addPhoenixEaves(scene, 0, 5.28, -10.6, 8.6, 1.15)

  // Carved Dragon & Phoenix architectural relief frieze above central temple bay
  reliefPanel('/heritage-textures/dragon-phoenix-lintel.jpg', 4.5, 1.38, 0, 5.82, -0.14)

  // 6 Hanging Hue Imperial Red Silk Lanterns with gold tassels
  for (const lx of [-5.2, -3.2, -1.4, 1.4, 3.2, 5.2]) {
    addHangingLantern(scene, lx, 4.88, 0.3, 1.0)
  }

  // Grand Golden Horizontal Plaque (Hoành phi sơn son thếp vàng khắc tên dòng họ)
  const boardCanvas = document.createElement('canvas')
  boardCanvas.width = 1024
  boardCanvas.height = 256
  const bctx = boardCanvas.getContext('2d')
  bctx.fillStyle = '#7c1717'
  bctx.fillRect(0, 0, 1024, 256)
  bctx.strokeStyle = '#e5bd5c'
  bctx.lineWidth = 14
  bctx.strokeRect(12, 12, 1000, 232)
  bctx.lineWidth = 4
  bctx.strokeRect(28, 28, 968, 200)
  bctx.fillStyle = '#f8d878'
  bctx.font = 'bold 84px Georgia'
  bctx.textAlign = 'center'
  bctx.textBaseline = 'middle'
  bctx.fillText(inscription || 'NHÀ THỜ TỘC', 512, 132, 920)
  const boardMap = new THREE.CanvasTexture(boardCanvas)
  boardMap.colorSpace = THREE.SRGBColorSpace
  place(new THREE.PlaneGeometry(4.6, 1.15), new THREE.MeshBasicMaterial({ map: boardMap }), 0, 4.55, -1.25, false)
  sign(inscription || 'NHÀ THỜ TỘC', 0, 4.7, -0.17, 4.0, 0.82)

  // Single Grand Confucian Ancestral Altar (1 Bàn thờ Nho giáo duy nhất — Mỗi đời 1 tầng riêng biệt)
  // - Đời 1 (Thủy Tổ) nằm riêng ở tầng cao nhất, chính giữa
  // - Đời 2, Đời 3, Đời 4... mỗi đời 1 tầng bậc thang riêng biệt (KHÔNG gộp chung 2 đời trên cùng 1 hàng)
  // - Mỗi bậc cao hơn toàn bộ chiều cao bài vị hàng trước -> 100% dễ nhìn, không bị che
  const altarWidth = 10.6
  const altarBaseHeight = 0.96
  const altarFloorY = 0.84
  const altarTopY = altarFloorY + altarBaseHeight
  const altarDepth = 2.65
  const altarCenterZ = -7.95

  // Main Confucian altar body (gỗ trầm + mặt sơn son + viền chỉ vàng kỷ hà Nho giáo)
  box(altarWidth, altarBaseHeight, altarDepth, 0, altarFloorY + altarBaseHeight / 2, altarCenterZ, darkWood)
  box(altarWidth - 0.5, altarBaseHeight - 0.24, 0.06, 0, altarFloorY + altarBaseHeight / 2, altarCenterZ + altarDepth / 2 + 0.01, lacquerRed)
  box(altarWidth + 0.16, 0.09, altarDepth + 0.14, 0, altarTopY + 0.045, altarCenterZ, goldTrim)
  box(altarWidth - 0.42, 0.05, 0.08, 0, altarTopY - 0.14, altarCenterZ + altarDepth / 2 + 0.02, goldTrim)
  box(altarWidth - 0.42, 0.05, 0.08, 0, altarFloorY + 0.14, altarCenterZ + altarDepth / 2 + 0.02, goldTrim)
  for (const dx of [-3.4, -1.15, 1.15, 3.4]) {
    box(0.08, altarBaseHeight - 0.24, 0.08, dx, altarFloorY + altarBaseHeight / 2, altarCenterZ + altarDepth / 2 + 0.02, goldTrim)
  }

  // Lower front offering table (Hương án / Bàn cúng đặt thấp hơn ở phía trước để không che bài vị)
  const offeringW = 5.4
  const offeringH = 0.72
  const offeringD = 0.96
  const offeringZ = altarCenterZ + altarDepth / 2 + offeringD / 2 + 0.16
  box(offeringW, offeringH, offeringD, 0, altarFloorY + offeringH / 2, offeringZ, darkWood)
  box(offeringW - 0.36, offeringH - 0.22, 0.05, 0, altarFloorY + offeringH / 2, offeringZ + offeringD / 2 + 0.01, lacquerRed)
  box(offeringW + 0.12, 0.07, offeringD + 0.1, 0, altarFloorY + offeringH + 0.035, offeringZ, goldTrim)
  const offeringTopY = altarFloorY + offeringH + 0.07

  // Realistic Vietnamese Bronze Altar Incense Burner (Bát hương / Đỉnh đồng Tam Túc chuẩn thực tế)
  const darkBronze = new THREE.MeshStandardMaterial({ color: 0x5c3e1e, metalness: 0.74, roughness: 0.34 })
  const burnishedGold = new THREE.MeshStandardMaterial({ color: 0xe2b64d, metalness: 0.78, roughness: 0.26 })
  const ashMat = new THREE.MeshStandardMaterial({ color: 0xcbc6bc, roughness: 0.96 })
  const burnerGroup = new THREE.Group()
  burnerGroup.position.set(0, offeringTopY, offeringZ)

  // Stepped rosewood stand (Đế gỗ trầm tam cấp đỡ bát hương)
  const standLower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.055, 24), darkWood)
  standLower.position.y = 0.0275
  const standUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.045, 24), darkWood)
  standUpper.position.y = 0.075
  const standGoldRing = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.01, 10, 28), burnishedGold)
  standGoldRing.rotation.x = Math.PI / 2
  standGoldRing.position.y = 0.095
  burnerGroup.add(standLower, standUpper, standGoldRing)

  // 3 sculpted tripod legs (3 chân quỳ Tam Túc)
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3 + Math.PI / 2
    const lx = Math.cos(angle) * 0.165
    const lz = Math.sin(angle) * 0.165
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.024, 0.11, 12), darkBronze)
    leg.position.set(lx, 0.145, lz)
    leg.rotation.z = -Math.cos(angle) * 0.18
    leg.rotation.x = Math.sin(angle) * 0.18
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), burnishedGold)
    paw.scale.set(1.1, 0.65, 1.1)
    paw.position.set(lx * 1.1, 0.105, lz * 1.1)
    burnerGroup.add(leg, paw)
  }

  // Classic curved bronze urn belly (Bầu lư hương đồng tiện chuẩn cổ điển)
  const urnProfile = [
    [0.06, 0.16],
    [0.18, 0.17],
    [0.255, 0.24],
    [0.275, 0.31],
    [0.245, 0.38],
    [0.205, 0.435],
    [0.235, 0.475],
    [0.265, 0.495],
    [0.265, 0.52],
    [0.225, 0.52],
    [0.20, 0.455],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  const altarBurnerBody = new THREE.Mesh(new THREE.LatheGeometry(urnProfile, 36), darkBronze)
  altarBurnerBody.castShadow = true
  altarBurnerBody.receiveShadow = true
  altarBurnerBody.userData.isAltarUrn = true
  burnerGroup.add(altarBurnerBody)

  // Embossed golden decorative bands & front Song Long sun medallion (Gân đồng vàng + mặt nguyệt trước bát hương)
  const bellyBand = new THREE.Mesh(new THREE.TorusGeometry(0.273, 0.011, 10, 36), burnishedGold)
  bellyBand.rotation.x = Math.PI / 2
  bellyBand.position.y = 0.31
  const neckBand = new THREE.Mesh(new THREE.TorusGeometry(0.208, 0.01, 10, 32), burnishedGold)
  neckBand.rotation.x = Math.PI / 2
  neckBand.position.y = 0.435
  const rimBand = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.013, 10, 36), burnishedGold)
  rimBand.rotation.x = Math.PI / 2
  rimBand.position.y = 0.515
  const medallion = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.016, 20), burnishedGold)
  medallion.rotation.x = Math.PI / 2
  medallion.position.set(0, 0.31, 0.272)
  burnerGroup.add(bellyBand, neckBand, rimBand, medallion)

  // Symmetrical curved cloud/dragon ear handles (Đôi tai mây đồng uốn hai bên)
  for (const side of [-1, 1]) {
    const earCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.215, 0.46, 0),
      new THREE.Vector3(side * 0.345, 0.51, 0),
      new THREE.Vector3(side * 0.365, 0.40, 0),
      new THREE.Vector3(side * 0.32, 0.31, 0),
      new THREE.Vector3(side * 0.255, 0.27, 0),
    ])
    const earMesh = new THREE.Mesh(new THREE.TubeGeometry(earCurve, 20, 0.024, 10, false), burnishedGold)
    earMesh.castShadow = true
    burnerGroup.add(earMesh)
  }

  // White ash bed inside the mouth of the bronze burner (Lớp tro nếp trong bát hương)
  const altarAshBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.195, 0.03, 28), ashMat)
  altarAshBowl.position.y = 0.485
  altarAshBowl.userData.isAltarUrn = true
  burnerGroup.add(altarAshBowl)

  // 3 starter ceremonial incense sticks standing gracefully in the ash bed
  const stickWoodMat = new THREE.MeshStandardMaterial({ color: 0xb92b27, roughness: 0.7 })
  const stickBodyMat = new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.85 })
  const emberGlowMat = new THREE.MeshBasicMaterial({ color: 0xff6b2b })
  for (const [sx, sz, tilt] of [[-0.045, 0.01, 0.07], [0, -0.015, 0], [0.045, 0.01, -0.07]]) {
    const stickGroup = new THREE.Group()
    stickGroup.position.set(sx, 0.49, sz)
    stickGroup.rotation.z = tilt
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.09, 6), stickWoodMat)
    foot.position.y = 0.045
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.006, 0.2, 6), stickBodyMat)
    body.position.y = 0.19
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), emberGlowMat)
    ember.position.y = 0.295
    stickGroup.add(foot, body, ember)
    burnerGroup.add(stickGroup)
  }

  scene.add(burnerGroup)
  if (Array.isArray(urnTargets)) {
    urnTargets.push(altarBurnerBody, altarAshBowl)
  }
  const altarUrnPosition = new THREE.Vector3(0, offeringTopY + 0.5, offeringZ)

  // Flanking brass candlesticks & lotus vases at outer corners of offering table (never blocking tablets)
  addAltarSacredSet(scene, 0, offeringTopY, offeringZ, offeringW * 0.43)

  // Block walking into the altar & offering table
  obstacles.push([-altarWidth / 2 - 0.15, altarWidth / 2 + 0.15, altarCenterZ - altarDepth / 2 - 0.1, offeringZ + offeringD / 2 + 0.15])

  // Dynamic Generation-Per-Tier Altar Group (Mỗi đời là 1 tầng riêng biệt)
  const altarTabletsGroup = new THREE.Group()
  scene.add(altarTabletsGroup)
  const defaultTabletMat = new THREE.MeshStandardMaterial({ color: 0x3b1212, roughness: 0.45 })

  function makeGenLabelPlane(text, width = 0.86, height = 0.18) {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 64
    const ctx = c.getContext('2d')
    ctx.fillStyle = '#5c1414'
    ctx.fillRect(0, 0, 256, 64)
    ctx.strokeStyle = '#e5bd5c'
    ctx.lineWidth = 6
    ctx.strokeRect(4, 4, 248, 56)
    ctx.fillStyle = '#fae08c'
    ctx.font = 'bold 30px Georgia'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 128, 34, 232)
    const map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    return new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map })
    )
  }

  // Generate center-out column indices (Chính trung -> Tả Chiêu -> Hữu Mục)
  function centerOutOrder(count) {
    const mid = (count - 1) / 2
    return Array.from({ length: count }, (_, idx) => idx).sort((a, b) => {
      const da = Math.abs(a - mid)
      const db = Math.abs(b - mid)
      if (Math.abs(da - db) > 1e-6) return da - db
      return a - b
    })
  }

  function addBoxToAltar(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    altarTabletsGroup.add(m)
    return m
  }

  /**
   * Rebuilds the stepped Confucian tiers & tablets so EACH generation sits on its own exclusive tier:
   * - Tier 0 (highest, back): Đời 1 (Thủy Tổ)
   * - Tier 1: Đời 2
   * - Tier 2: Đời 3 ...
   */
  function rebuildTempleAltar(links = null) {
    // Properly remove and dispose old meshes in altarTabletsGroup (deduplicating shared geometries)
    const disposedGeos = new Set()
    const disposedMats = new Set()
    while (altarTabletsGroup.children.length > 0) {
      const child = altarTabletsGroup.children[0]
      altarTabletsGroup.remove(child)
      if (child.geometry && !disposedGeos.has(child.geometry)) {
        disposedGeos.add(child.geometry)
        child.geometry.dispose()
      }
      if (
        child.material &&
        !disposedMats.has(child.material) &&
        child.material !== darkWood &&
        child.material !== lacquerRed &&
        child.material !== goldTrim &&
        child.material !== defaultTabletMat
      ) {
        disposedMats.add(child.material)
        child.material.map?.dispose?.()
        child.material.dispose?.()
      }
    }
    plaques.length = 0

    // Group slots strictly by generation
    const tiers = [] // [{ label: 'ĐỜI 1', slotIds: [1, 2] }, ...]
    const assignedEntries = links
      ? Object.entries(links)
          .map(([grave, member]) => ({ graveId: Number(grave), member }))
          .filter((item) => item.member)
      : []

    if (assignedEntries.length > 0) {
      const byGen = new Map()
      for (const item of assignedEntries) {
        const g = item.member.generation && item.member.generation < 90 ? Number(item.member.generation) : 99
        if (!byGen.has(g)) byGen.set(g, [])
        byGen.get(g).push(item.graveId)
      }
      const sortedGens = [...byGen.keys()].sort((a, b) => a - b)
      for (const g of sortedGens) {
        const ids = byGen.get(g).sort((a, b) => a - b)
        tiers.push({
          label: g < 90 ? `ĐỜI ${g}` : 'CÁC VỊ KHÁC',
          slotIds: ids,
        })
      }
    } else {
      // Clean default Confucian 3-generation layout before family members finish loading
      const total = Math.max(16, Math.min(24, Number(slotCount) || 24))
      const g1 = [1, 2]
      const g2Count = Math.min(6, Math.max(4, Math.floor((total - 2) * 0.4)))
      const g2 = Array.from({ length: g2Count }, (_, i) => i + 3)
      const g3 = Array.from({ length: Math.max(4, total - 2 - g2Count) }, (_, i) => i + 3 + g2Count)
      tiers.push({ label: 'ĐỜI 1', slotIds: g1 })
      tiers.push({ label: 'ĐỜI 2', slotIds: g2 })
      tiers.push({ label: 'ĐỜI 3', slotIds: g3 })
    }

    const tierCount = tiers.length
    const maxCols = Math.max(...tiers.map((t) => t.slotIds.length), 1)

    // Keep total height strictly below tie beam (5.05m) while guaranteeing tierStepY > fullTabletHeight (zero occlusion)
    const maxVerticalBudget = 2.65 // from altarTopY (1.89) up to ~4.54m
    const baseScaleByCols = maxCols <= 8 ? 0.94 : maxCols <= 11 ? 0.82 : maxCols <= 14 ? 0.72 : 0.62
    const maxScaleByTiers = tierCount <= 3 ? 0.94 : tierCount === 4 ? 0.76 : tierCount === 5 ? 0.62 : 0.52
    const tabletScale = Math.min(baseScaleByCols, maxScaleByTiers)
    const fullTabletHeight = 0.78 * tabletScale

    const desiredStepY = fullTabletHeight + 0.1
    const maxStepY = tierCount > 1 ? (maxVerticalBudget - fullTabletHeight) / (tierCount - 1) : 0
    const tierStepY = tierCount > 1 ? Math.max(fullTabletHeight + 0.04, Math.min(desiredStepY, maxStepY)) : 0
    const tierStepZ = tierCount > 1 ? (altarDepth - 0.52) / (tierCount - 1) : 0
    const backTierZ = tierCount > 1 ? altarCenterZ - altarDepth / 2 + 0.3 : altarCenterZ

    const tabletGeo = new THREE.PlaneGeometry(0.46 * tabletScale, 0.72 * tabletScale)

    for (let t = 0; t < tierCount; t++) {
      const tier = tiers[t]
      const rise = (tierCount - 1 - t) * tierStepY
      const rowZ = backTierZ + t * tierStepZ
      const stepWidth = altarWidth - 0.24 - (tierCount - 1 - t) * 0.14
      const stepDepth = Math.min(0.6, Math.max(0.36, tierStepZ + 0.06))

      // Solid stepped Confucian wooden riser for elevated tiers
      if (rise > 0.01) {
        addBoxToAltar(stepWidth, rise, stepDepth, 0, altarTopY + 0.09 + rise / 2, rowZ, darkWood)
        addBoxToAltar(stepWidth + 0.04, 0.045, 0.05, 0, altarTopY + 0.09 + rise, rowZ + stepDepth / 2, goldTrim)
      }

      // Generation marker plaque on the left & right front edge of each tier
      const labelY = altarTopY + 0.09 + rise - Math.min(0.14, rise * 0.35)
      if (rise >= 0.16) {
        const leftLabel = makeGenLabelPlane(tier.label, 0.76, 0.17)
        leftLabel.position.set(-stepWidth / 2 + 0.55, labelY, rowZ + stepDepth / 2 + 0.032)
        const rightLabel = makeGenLabelPlane(tier.label, 0.76, 0.17)
        rightLabel.position.set(stepWidth / 2 - 0.55, labelY, rowZ + stepDepth / 2 + 0.032)
        altarTabletsGroup.add(leftLabel, rightLabel)
      } else {
        // Front-most tier generation plaque on the front face of the altar top trim
        const frontLabel = makeGenLabelPlane(tier.label, 0.76, 0.17)
        frontLabel.position.set(-stepWidth / 2 + 0.55, altarTopY - 0.05, altarCenterZ + altarDepth / 2 + 0.085)
        altarTabletsGroup.add(frontLabel)
      }

      // Place this generation's tablets centered cleanly on its exclusive tier (Chính trung -> Tả Chiêu -> Hữu Mục)
      const count = tier.slotIds.length
      const rowY = altarTopY + 0.09 + rise + 0.425 * tabletScale
      const maxUsableW = stepWidth - 1.3
      const idealGap = Math.max(0.68 * tabletScale, Math.min(1.05 * tabletScale, maxUsableW / Math.max(1, count)))
      const spanW = count > 1 ? Math.min(maxUsableW, (count - 1) * idealGap) : 0
      const order = centerOutOrder(count)

      for (let i = 0; i < count; i++) {
        const colIdx = order[i]
        const tx = count === 1 ? 0 : (colIdx / (count - 1) - 0.5) * spanW
        const slotId = tier.slotIds[i]
        const s = tabletScale

        addBoxToAltar(0.56 * s, 0.085 * s, 0.22 * s, tx, rowY - 0.385 * s, rowZ - 0.02, darkWood)
        addBoxToAltar(0.52 * s, 0.78 * s, 0.06, tx, rowY, rowZ - 0.035, lacquerRed)
        addBoxToAltar(0.56 * s, 0.055 * s, 0.08, tx, rowY + 0.405 * s, rowZ - 0.035, goldTrim)

        const plaque = new THREE.Mesh(tabletGeo, defaultTabletMat)
        plaque.position.set(tx, rowY, rowZ + 0.006)
        plaque.userData.graveId = slotId
        plaque.userData.isTempleTablet = true
        plaque.userData.generationLabel = tier.label
        altarTabletsGroup.add(plaque)
        plaques.push(plaque)
      }
    }

    return plaques
  }

  // Initial default render before roster arrives
  rebuildTempleAltar(null)

  // Decorative courtyard grass tufts along outer walls
  for (let i = 0; i < 80; i++) {
    const side = i % 2 ? -1 : 1
    grass.push([side * (10.5 + 0.5 * Math.sin(i * 3.1)), 0, -9 + (i % 20) * 1.1])
  }

  return { rebuildTempleAltar, altarUrnPosition }
}
