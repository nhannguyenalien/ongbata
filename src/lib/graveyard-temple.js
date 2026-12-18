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

let activeHallHalfW = 8.4

/**
 * Smooth ground elevation for walking up the Hue Imperial dragon stairs onto the temple hall floor.
 */
export function getTempleGroundY(x, z) {
  if (z > 2.55) return 0.02
  if (z <= 0.65 && Math.abs(x) <= activeHallHalfW) return 0.8
  if (Math.abs(x) <= 2.95) {
    const t = THREE.MathUtils.clamp((2.55 - z) / (2.55 - 0.65), 0, 1)
    return 0.02 + t * 0.78
  }
  return 0.02
}

/**
 * Auto-scaling Hue Imperial & Confucian Ancestral Temple (Nhà thờ tộc Nho giáo tự mở rộng):
 * - Displays 100% of ALL generations and ALL ancestral tablets AT ONCE (no tabs or pagination!)
 * - Automatically expands hall width (3 -> 5 -> 7 bays), hall depth, and roof height to fit
 *   everything from a small 3-generation family to a grand 15+ generation clan (hundreds of ancestors)
 * - Strictly 1 generation per stepped tier: Đời 1 (top, center) has the LARGEST tablets;
 *   subsequent generations step down and become progressively smaller, with ZERO occlusion
 * - Realistic Vietnamese bronze Đỉnh đồng / Bát hương Tam Túc on the front offering table
 */
export function buildTemple({
  scene, box, place, sign, roof, urn, reliefPanel, stone, trim, earth,
  tile, bronze, obstacles, grass, plaques, urnTargets, inscription, slotCount = 24, memberLinks = null,
}) {
  // 1. Group all assigned family members strictly by generation (Đời 1, Đời 2, ..., Đời N)
  const MAX_COLS_PER_ROW = 34
  const tiers = [] // [{ label, gen, slotIds: [graveId, ...] }]

  const assigned = memberLinks
    ? Object.entries(memberLinks)
        .map(([grave, member]) => ({ graveId: Number(grave), member }))
        .filter((x) => x.member)
    : []

  if (assigned.length > 0) {
    const byGen = new Map()
    for (const item of assigned) {
      const g = item.member.generation && item.member.generation < 90 ? Number(item.member.generation) : 99
      if (!byGen.has(g)) byGen.set(g, [])
      byGen.get(g).push(item.graveId)
    }
    const sortedGens = [...byGen.keys()].sort((a, b) => a - b)
    for (const g of sortedGens) {
      const ids = byGen.get(g).sort((a, b) => a - b)
      const baseLabel = g < 90 ? `ĐỜI ${g}` : 'CÁC VỊ KHÁC'
      // If a single generation is extraordinarily huge (>34), split cleanly into consecutive sub-tiers
      if (ids.length <= MAX_COLS_PER_ROW) {
        tiers.push({ label: baseLabel, gen: g, slotIds: ids })
      } else {
        const chunks = Math.ceil(ids.length / MAX_COLS_PER_ROW)
        const perChunk = Math.ceil(ids.length / chunks)
        for (let c = 0; c < chunks; c++) {
          tiers.push({
            label: baseLabel,
            gen: g,
            slotIds: ids.slice(c * perChunk, (c + 1) * perChunk),
          })
        }
      }
    }
  } else {
    // Fallback default 3-generation layout when no members are linked yet
    const total = Math.max(16, Math.min(24, Number(slotCount) || 24))
    tiers.push({ label: 'ĐỜI 1', gen: 1, slotIds: [1, 2] })
    tiers.push({ label: 'ĐỜI 2', gen: 2, slotIds: [3, 4, 5, 6, 7, 8] })
    tiers.push({
      label: 'ĐỜI 3',
      gen: 3,
      slotIds: Array.from({ length: Math.max(4, total - 8) }, (_, i) => i + 9),
    })
  }

  // 2. Compute tablet scales (Đời 1 LARGEST -> lower generations progressively smaller)
  // For large clans (8+ generations), keep vertical height sleek so the temple maintains a majestic
  // wide horizontal Vietnamese Imperial Palace silhouette (width : height ~ 2.4 : 1) instead of a tall box.
  const tierCount = tiers.length
  const isGrandClan = tierCount >= 7
  const topScale = isGrandClan ? 1.06 : 1.22
  const botScale = isGrandClan ? 0.56 : 0.70
  const tierScales = tiers.map((_, idx) => {
    if (tierCount === 1) return 1.2
    const ratio = idx / (tierCount - 1)
    return Number((topScale - ratio * (topScale - botScale)).toFixed(3))
  })

  // Compute exact step rises from front tier (rise = 0) up to Đời 1 so ZERO tablets are ever occluded
  const tierRises = new Array(tierCount).fill(0)
  const stepClearance = isGrandClan ? 0.06 : 0.12
  for (let t = tierCount - 2; t >= 0; t--) {
    const frontFullH = 0.78 * tierScales[t + 1]
    tierRises[t] = tierRises[t + 1] + frontFullH + stepClearance
  }
  const topTabletTopY = 0.84 + 0.96 + 0.09 + tierRises[0] + 0.82 * tierScales[0]

  // 3. Auto-scale altar & temple hall dimensions with classic wide Imperial proportions (width >= 2.3 * wallH)
  const tierNaturalWidths = tiers.map((tier, idx) => {
    const s = tierScales[idx]
    const pitch = Math.max(0.66 * s, 0.54)
    return Math.max(3.6, tier.slotIds.length * pitch + 2.2)
  })
  // Monotonically non-decreasing tapered pyramid widths from top (Đời 1) down to front (Đời N)
  const tierStepWidths = [...tierNaturalWidths]
  for (let t = 1; t < tierCount; t++) {
    tierStepWidths[t] = Math.max(tierStepWidths[t], tierStepWidths[t - 1] + 0.55)
  }
  const altarWidth = Math.min(34.0, Math.max(10.8, tierStepWidths[tierCount - 1] + 0.8))
  const tierStepZ = tierCount <= 4 ? 0.68 : tierCount <= 8 ? 0.54 : 0.44
  const altarDepth = Math.max(2.65, (tierCount - 1) * tierStepZ + 1.05)

  // Hall wall height stays sleek; hall width expands to keep majestic horizontal 2.3:1 imperial palace ratio
  const hallWallH = Math.max(4.6, topTabletTopY - 0.8 + 1.25)
  const hallInnerW = Math.min(40.0, Math.max(16.0, altarWidth + 5.6, hallWallH * 2.35))
  const hallHalfW = hallInnerW / 2
  activeHallHalfW = hallHalfW + 0.5

  // Keep front of hall anchored around z = -0.4 so the courtyard, lotus pond, and dragon stairs stay seamlessly aligned
  const frontColZ = -0.4
  const offeringD = 0.96
  const offeringZ = -4.55
  const altarFrontZ = offeringZ - offeringD / 2 - 0.55
  const altarCenterZ = altarFrontZ - altarDepth / 2
  const altarBackZ = altarFrontZ - altarDepth
  const backWallZ = Math.min(-9.85, altarBackZ - 0.95)
  const hallDepth = frontColZ - backWallZ + 0.65
  const hallCenterZ = (frontColZ + backWallZ) / 2
  const beamY = 0.8 + hallWallH - 0.05

  // Materials
  const terracotta = new THREE.MeshStandardMaterial({
    map: createBatTrangPavingTexture(Math.ceil(hallInnerW * 0.9), Math.ceil((hallDepth + 20) * 0.6)),
    roughness: 0.88,
  })
  const darkWood = new THREE.MeshStandardMaterial({ color: 0x452216, roughness: 0.62 })
  const lacquerRed = new THREE.MeshStandardMaterial({ color: 0x941a1a, roughness: 0.38, metalness: 0.12 })
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xdfb04a, metalness: 0.55, roughness: 0.3 })
  const imperialWall = new THREE.MeshStandardMaterial({
    map: createHueWallTexture(Math.max(5, Math.round(hallInnerW / 3)), Math.max(1, Math.round(hallWallH / 4.5))),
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

  // Misty Hue mountain horizon backdrop
  addDistantMountains(scene)

  // Warm sacred golden lighting distributed across the entire width & height of the altar
  const lightCols = Math.max(3, Math.min(7, Math.ceil(altarWidth / 5.5)))
  for (let i = 0; i < lightCols; i++) {
    const frac = lightCols === 1 ? 0 : i / (lightCols - 1) - 0.5
    const lx = frac * (altarWidth * 0.82)
    const light = new THREE.PointLight(0xffd488, 4.4, Math.max(18, altarDepth * 2.2), 1.35)
    light.position.set(lx, Math.min(beamY - 0.4, topTabletTopY + 0.6), altarFrontZ + 1.2)
    scene.add(light)
  }
  const hallGlowFront = new THREE.PointLight(0xffb86c, 3.0, 16, 1.5)
  hallGlowFront.position.set(0, Math.min(5.2, beamY - 0.5), 0.6)
  scene.add(hallGlowFront)

  // Courtyard paving & perimeter walls (expand smoothly with hall width & depth)
  const yardW = Math.max(24, hallInnerW + 8.4)
  const yardBackZ = backWallZ - 2.0
  const yardFrontZ = 14.5
  const yardDepth = yardFrontZ - yardBackZ
  const yardCenterZ = (yardFrontZ + yardBackZ) / 2
  const wallX = yardW / 2 - 0.6

  box(yardW, 0.34, yardDepth, 0, -0.22, yardCenterZ, terracotta, false)
  box(yardW + 2, 0.24, yardDepth + 2, 0, -0.34, yardCenterZ, earth, false)

  for (const side of [-1, 1]) {
    const x = side * wallX
    box(0.38, 1.2, yardDepth - 2.2, x, 0.6, yardCenterZ - 0.4, imperialWall)
    box(0.54, 0.14, yardDepth - 2.0, x, 1.26, yardCenterZ - 0.4, redTile)
    obstacles.push([x - 0.3, x + 0.3, yardBackZ, 13.8])
  }

  // Front Hue Imperial Gate Pillars (Trụ biểu Cung Đình)
  for (const side of [-1, 1]) {
    const px = side * 3.15
    box(1.04, 0.3, 1.04, px, 0.15, 13.2, stone)
    box(0.76, 4.35, 0.76, px, 2.32, 13.2, imperialWall)
    box(0.94, 0.18, 0.94, px, 4.55, 13.2, goldTrim)
    reliefPanel('/heritage-textures/dragon-pillar-relief.jpg', 0.6, 3.3, px, 2.32, 13.59)
    addStoneGuardian(scene, px, 4.64, 13.2, 1, 1.12)
    obstacles.push([px - 0.55, px + 0.55, 12.65, 13.75])

    const wingW = Math.max(4, wallX - 3.65)
    const wx = side * (3.65 + wingW / 2)
    box(wingW, 1.15, 0.38, wx, 0.58, 13.2, imperialWall)
    box(wingW + 0.2, 0.14, 0.52, wx, 1.22, 13.2, redTile)
    obstacles.push([wx - wingW / 2, wx + wingW / 2, 12.9, 13.5])
  }

  // Half-Moon Lotus Pond & Arched Stone Bridge in forecourt
  addHueLotusPond(scene, 0, 9.2, 8.6, 3.0)
  obstacles.push([-4.6, -1.35, 7.6, 10.8])
  obstacles.push([1.35, 4.6, 7.6, 10.8])

  // Courtyard Imperial Bronze Incense Urn
  urn(5.3)

  // Raised Stone Podium (expands with hallInnerW & hallDepth)
  const podiumW = hallInnerW + 1.0
  const podiumFrontZ = 1.3
  const podiumBackZ = backWallZ - 0.65
  const podiumD = podiumFrontZ - podiumBackZ
  const podiumCenterZ = (podiumFrontZ + podiumBackZ) / 2
  box(podiumW, 0.78, podiumD, 0, 0.39, podiumCenterZ, stone)
  box(podiumW + 0.3, 0.1, podiumD + 0.3, 0, 0.8, podiumCenterZ, trim)

  // Carved Stone Balustrades flanking the front of the raised veranda
  addHueBalustrade(scene, -(podiumW / 2 - 0.2), -3.15, 1.25, 0.84)
  addHueBalustrade(scene, 3.15, podiumW / 2 - 0.2, 1.25, 0.84)
  obstacles.push([-(podiumW / 2 + 0.1), -2.95, 0.95, 1.55])
  obstacles.push([2.95, podiumW / 2 + 0.1, 0.95, 1.55])

  // 3-Step Imperial Staircase + Twin Dragon Rails
  box(5.6, 0.24, 0.68, 0, 0.12, 2.25, stone)
  box(5.6, 0.48, 0.68, 0, 0.24, 1.62, stone)
  box(5.6, 0.72, 0.68, 0, 0.36, 0.99, stone)
  for (const side of [-1, 1]) {
    addDragonStairRail(scene, side * 2.95, 2.45, 0.85, 0.02, 0.8)
    obstacles.push([side * 2.95 - 0.25, side * 2.95 + 0.25, 0.8, 2.6])
    addImperialFlowerPot(scene, side * 3.8, 0, 2.6, 1.15)
    addImperialFlowerPot(scene, side * 4.3, 0, 12.2, 1.1)
  }

  // Imperial Yellow Back & Side Walls of the auto-sized temple hall (open front)
  const wallCenterY = 0.8 + hallWallH / 2
  box(hallInnerW, hallWallH, 0.46, 0, wallCenterY, backWallZ, imperialWall)
  obstacles.push([-hallHalfW, hallHalfW, backWallZ - 0.25, backWallZ + 0.35])
  for (const side of [-1, 1]) {
    const sx = side * (hallHalfW - 0.2)
    box(0.46, hallWallH, hallDepth, sx, wallCenterY, hallCenterZ, imperialWall)
    obstacles.push([sx - 0.3, sx + 0.3, backWallZ, 0.3])
  }

  // Group for front roof/lintel/valances + inner pillars that hides cleanly in "Toàn bộ bài vị" view
  // so 100% of ALL generations are completely unobstructed with ZERO pillars slicing across the tablets!
  const facadeCutawayGroup = new THREE.Group()
  scene.add(facadeCutawayGroup)

  function cutawayBox(w, h, d, x, y, z, mat) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat)
    m.position.set(x, y, z)
    m.castShadow = true
    m.receiveShadow = true
    facadeCutawayGroup.add(m)
    return m
  }

  // Always 4 classic, stout crimson lacquer pillars (3 gian truyền thống: 2 cột biên ngoài + 2 cột gian giữa)
  // Thickness scales proportionally with wall height so pillars never look skinny or crowded!
  const outerColX = hallHalfW - 1.35
  const innerColX = Math.max(2.8, hallHalfW * 0.36)
  const colPositions = [-outerColX, -innerColX, innerColX, outerColX]
  const bayCount = 3
  const colRadiusTop = Math.min(0.38, Math.max(0.24, hallWallH * 0.042))
  const colRadiusBot = colRadiusTop * 1.12
  const colGeo = new THREE.CylinderGeometry(colRadiusTop, colRadiusBot, hallWallH, 20)
  const baseGeoCol = new THREE.CylinderGeometry(colRadiusBot * 1.4, colRadiusBot * 1.55, 0.24, 20)
  const goldBandGeo = new THREE.CylinderGeometry(colRadiusBot * 1.06, colRadiusBot * 1.06, 0.16, 20)

  colPositions.forEach((x, idx) => {
    const isInner = idx === 1 || idx === 2
    const targetGroup = isInner ? facadeCutawayGroup : scene
    const colMesh = new THREE.Mesh(colGeo, lacquerRed)
    colMesh.position.set(x, wallCenterY, frontColZ)
    colMesh.castShadow = true
    colMesh.receiveShadow = true
    const baseMesh = new THREE.Mesh(baseGeoCol, stone)
    baseMesh.position.set(x, 0.94, frontColZ)
    const lowBand = new THREE.Mesh(goldBandGeo, goldTrim)
    lowBand.position.set(x, 1.24, frontColZ)
    const topBand = new THREE.Mesh(goldBandGeo, goldTrim)
    topBand.position.set(x, beamY - 0.18, frontColZ)
    targetGroup.add(colMesh, baseMesh, lowBand, topBand)
    obstacles.push([x - colRadiusBot - 0.1, x + colRadiusBot + 0.1, frontColZ - 0.35, frontColZ + 0.35])
  })

  // Imperial Couplets on the 2 central front columns (part of cutaway group so they don't block tablets in Toàn bộ bài vị)
  const coupletY = Math.min(3.5, 0.8 + hallWallH * 0.5)
  addImperialCouplet(facadeCutawayGroup, ['TỔ', 'CÔNG', 'TÔNG', 'ĐỨC', 'THIÊN', 'NIÊN', 'THỊNH'], -innerColX, coupletY, frontColZ + colRadiusBot + 0.04)
  addImperialCouplet(facadeCutawayGroup, ['TỬ', 'HIẾU', 'TÔN', 'HIỀN', 'VẠN', 'ĐẠI', 'VINH'], innerColX, coupletY, frontColZ + colRadiusBot + 0.04)

  // Gilded Imperial Valances across the 3 classic bays
  for (let i = 0; i < bayCount; i++) {
    const bx = (colPositions[i] + colPositions[i + 1]) / 2
    const bw = Math.abs(colPositions[i + 1] - colPositions[i]) - colRadiusTop * 2.2
    addGildedValance(facadeCutawayGroup, bx, beamY - 0.65, frontColZ - 0.05, bw, 0.92)
  }

  // Top tie beam across the front facade
  cutawayBox(hallInnerW - 0.2, 0.44, 0.44, 0, beamY, frontColZ, lacquerRed)
  cutawayBox(hallInnerW - 0.2, 0.1, 0.46, 0, beamY - 0.24, frontColZ, goldTrim)

  // Two-Tier Hue Imperial Glazed Yellow Roof with generous sweeping overhangs!
  const roofWidth = hallInnerW + 3.2
  const halfSlopeD = hallDepth / 2 + 2.2
  const slopeAngle = 0.32
  const lowerRoofBaseY = beamY + 0.95
  for (const side of [-1, 1]) {
    const lowerSlope = cutawayBox(
      roofWidth,
      0.28,
      halfSlopeD,
      0,
      lowerRoofBaseY,
      hallCenterZ + side * (halfSlopeD * 0.45),
      imperialRoof
    )
    lowerSlope.rotation.x = side * slopeAngle
  }
  const upperW = roofWidth * 0.74
  const upperY = lowerRoofBaseY + halfSlopeD * 0.16 + 0.4
  cutawayBox(upperW, 0.78, Math.max(3.6, hallDepth * 0.32), 0, upperY, hallCenterZ, lacquerRed)
  const upperSlopeD = Math.max(2.9, hallDepth * 0.27)
  for (const side of [-1, 1]) {
    const upperSlope = cutawayBox(
      upperW + 0.8,
      0.24,
      upperSlopeD,
      0,
      upperY + 0.75,
      hallCenterZ + side * (upperSlopeD * 0.42),
      imperialRoof
    )
    upperSlope.rotation.x = side * 0.32
  }
  const ridgeY = upperY + 0.75 + upperSlopeD * 0.18
  cutawayBox(upperW + 0.8, 0.3, 0.46, 0, ridgeY, hallCenterZ, goldTrim)

  // Lưỡng Long Chầu Nguyệt + Phoenix Eaves
  const crestScale = Math.min(2.4, Math.max(1.65, hallInnerW * 0.085))
  addTwinDragonsCrest(facadeCutawayGroup, 0, ridgeY + 0.15, hallCenterZ, crestScale)
  addPhoenixEaves(facadeCutawayGroup, 0, ridgeY - 0.08, hallCenterZ, upperW / 2, 1.38)
  addPhoenixEaves(facadeCutawayGroup, 0, beamY + 0.05, frontColZ + 1.85, roofWidth / 2 - 0.3, 1.32)
  addPhoenixEaves(facadeCutawayGroup, 0, beamY + 0.05, backWallZ - 0.85, roofWidth / 2 - 0.3, 1.2)

  // Carved Dragon & Phoenix architectural relief frieze above central temple bay
  const friezeW = Math.min(6.4, Math.max(4.6, innerColX * 1.15))
  const frieze = reliefPanel('/heritage-textures/dragon-phoenix-lintel.jpg', friezeW, friezeW * 0.3, 0, beamY + 0.62, frontColZ + 0.3)
  if (frieze) facadeCutawayGroup.add(frieze)

  // Hanging Hue Imperial Red Silk Lanterns along the front veranda
  const lanternCount = Math.min(8, Math.max(6, Math.round(hallInnerW / 3.4)))
  for (let i = 0; i < lanternCount; i++) {
    const frac = i / (lanternCount - 1) - 0.5
    addHangingLantern(facadeCutawayGroup, frac * (hallInnerW - 3.6), beamY - 0.38, 0.35, 1.05)
  }

  // Grand Golden Horizontal Plaque (Hoành phi)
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
  const innerBoard = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 1.3), new THREE.MeshBasicMaterial({ map: boardMap }))
  innerBoard.position.set(0, beamY - 0.75, frontColZ - 0.85)
  facadeCutawayGroup.add(innerBoard)
  const frontSign = sign(inscription || 'NHÀ THỜ TỘC', 0, beamY - 0.58, frontColZ + 0.28, 4.6, 0.92)
  if (frontSign) facadeCutawayGroup.add(frontSign)

  // 4. Single Grand Confucian Ancestral Altar (1 Bàn thờ Nho giáo duy nhất — Hiện ĐẦY ĐỦ 100% các đời!)
  const altarBaseHeight = 0.96
  const altarFloorY = 0.84
  const altarTopY = altarFloorY + altarBaseHeight

  box(altarWidth, altarBaseHeight, altarDepth, 0, altarFloorY + altarBaseHeight / 2, altarCenterZ, darkWood)
  box(altarWidth - 0.5, altarBaseHeight - 0.24, 0.06, 0, altarFloorY + altarBaseHeight / 2, altarFrontZ + 0.01, lacquerRed)
  box(altarWidth + 0.16, 0.09, altarDepth + 0.14, 0, altarTopY + 0.045, altarCenterZ, goldTrim)
  box(altarWidth - 0.42, 0.05, 0.08, 0, altarTopY - 0.14, altarFrontZ + 0.02, goldTrim)
  box(altarWidth - 0.42, 0.05, 0.08, 0, altarFloorY + 0.14, altarFrontZ + 0.02, goldTrim)

  const panelDividers = Math.max(4, Math.min(12, Math.floor(altarWidth / 2.4)))
  for (let i = 1; i < panelDividers; i++) {
    const dx = -altarWidth / 2 + (i * altarWidth) / panelDividers
    box(0.08, altarBaseHeight - 0.24, 0.08, dx, altarFloorY + altarBaseHeight / 2, altarFrontZ + 0.02, goldTrim)
  }

  // Lower front offering table (Hương án phía trước — thấp hơn để không che bài vị)
  const offeringW = Math.min(7.2, Math.max(5.4, altarWidth * 0.42))
  const offeringH = 0.72
  box(offeringW, offeringH, offeringD, 0, altarFloorY + offeringH / 2, offeringZ, darkWood)
  box(offeringW - 0.36, offeringH - 0.22, 0.05, 0, altarFloorY + offeringH / 2, offeringZ + offeringD / 2 + 0.01, lacquerRed)
  box(offeringW + 0.12, 0.07, offeringD + 0.1, 0, altarFloorY + offeringH + 0.035, offeringZ, goldTrim)
  const offeringTopY = altarFloorY + offeringH + 0.07

  // Realistic Vietnamese Bronze Altar Incense Burner (Bát hương / Đỉnh đồng Tam Túc)
  const darkBronze = new THREE.MeshStandardMaterial({ color: 0x5c3e1e, metalness: 0.74, roughness: 0.34 })
  const burnishedGold = new THREE.MeshStandardMaterial({ color: 0xe2b64d, metalness: 0.78, roughness: 0.26 })
  const ashMat = new THREE.MeshStandardMaterial({ color: 0xcbc6bc, roughness: 0.96 })
  const burnerGroup = new THREE.Group()
  burnerGroup.position.set(0, offeringTopY, offeringZ)

  const standLower = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.055, 24), darkWood)
  standLower.position.y = 0.0275
  const standUpper = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.29, 0.045, 24), darkWood)
  standUpper.position.y = 0.075
  const standGoldRing = new THREE.Mesh(new THREE.TorusGeometry(0.275, 0.01, 10, 28), burnishedGold)
  standGoldRing.rotation.x = Math.PI / 2
  standGoldRing.position.y = 0.095
  burnerGroup.add(standLower, standUpper, standGoldRing)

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

  const urnProfile = [
    [0.06, 0.16], [0.18, 0.17], [0.255, 0.24], [0.275, 0.31], [0.245, 0.38],
    [0.205, 0.435], [0.235, 0.475], [0.265, 0.495], [0.265, 0.52], [0.225, 0.52], [0.20, 0.455],
  ].map(([r, y]) => new THREE.Vector2(r, y))
  const altarBurnerBody = new THREE.Mesh(new THREE.LatheGeometry(urnProfile, 36), darkBronze)
  altarBurnerBody.castShadow = true
  altarBurnerBody.receiveShadow = true
  altarBurnerBody.userData.isAltarUrn = true
  burnerGroup.add(altarBurnerBody)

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

  const altarAshBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.195, 0.03, 28), ashMat)
  altarAshBowl.position.y = 0.485
  altarAshBowl.userData.isAltarUrn = true
  burnerGroup.add(altarAshBowl)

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

  addAltarSacredSet(scene, 0, offeringTopY, offeringZ, offeringW * 0.43)
  obstacles.push([-altarWidth / 2 - 0.15, altarWidth / 2 + 0.15, altarBackZ - 0.1, offeringZ + offeringD / 2 + 0.15])

  // 5. Place ALL generations on their own exclusive stepped tiers (Đời 1 top & largest -> lower generations smaller)
  const defaultTabletMat = new THREE.MeshStandardMaterial({ color: 0x3b1212, roughness: 0.45 })

  function makeGenLabelPlane(text, width = 0.82, height = 0.18) {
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
    ctx.font = 'bold 28px Georgia'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(text, 128, 34, 232)
    const map = new THREE.CanvasTexture(c)
    map.colorSpace = THREE.SRGBColorSpace
    return new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }))
  }

  function centerOutOrder(count) {
    const mid = (count - 1) / 2
    return Array.from({ length: count }, (_, idx) => idx).sort((a, b) => {
      const da = Math.abs(a - mid)
      const db = Math.abs(b - mid)
      if (Math.abs(da - db) > 1e-6) return da - db
      return a - b
    })
  }

  const backTierZ = altarBackZ + 0.34
  for (let t = 0; t < tierCount; t++) {
    const tier = tiers[t]
    const s = tierScales[t]
    const rise = tierRises[t]
    const rowZ = backTierZ + t * tierStepZ
    // Graceful tapered Confucian pyramid dais (narrower & solemn at Đời 1, widening smoothly down to Đời N)
    const stepWidth = Math.min(altarWidth - 0.24, Math.max(4.4, tierStepWidths[t]))
    const stepDepth = Math.min(0.62, Math.max(0.36, tierStepZ + 0.06))

    if (rise > 0.01) {
      box(stepWidth, rise, stepDepth, 0, altarTopY + 0.09 + rise / 2, rowZ, darkWood)
      box(stepWidth + 0.04, 0.045, 0.05, 0, altarTopY + 0.09 + rise, rowZ + stepDepth / 2, goldTrim)
      const labelY = altarTopY + 0.09 + rise - Math.min(0.14, rise * 0.35)
      const leftLabel = makeGenLabelPlane(tier.label)
      leftLabel.position.set(-stepWidth / 2 + 0.56, labelY, rowZ + stepDepth / 2 + 0.032)
      const rightLabel = makeGenLabelPlane(tier.label)
      rightLabel.position.set(stepWidth / 2 - 0.56, labelY, rowZ + stepDepth / 2 + 0.032)
      scene.add(leftLabel, rightLabel)
    } else {
      const frontLabel = makeGenLabelPlane(tier.label)
      frontLabel.position.set(-stepWidth / 2 + 0.56, altarTopY - 0.05, altarFrontZ + 0.085)
      scene.add(frontLabel)
    }

    const count = tier.slotIds.length
    const rowY = altarTopY + 0.09 + rise + 0.425 * s
    const maxUsableW = stepWidth - 1.5
    const idealGap = Math.max(0.62 * s, Math.min(1.25 * s, maxUsableW / Math.max(1, count)))
    const spanW = count > 1 ? Math.min(maxUsableW, (count - 1) * idealGap) : 0

    // Share geometries across all tablets in this tier for fast WebGL rendering
    const pedGeo = new THREE.BoxGeometry(0.56 * s, 0.085 * s, 0.22 * s)
    const bodyGeo = new THREE.BoxGeometry(0.52 * s, 0.78 * s, 0.06)
    const capGeo = new THREE.BoxGeometry(0.56 * s, 0.055 * s, 0.08)
    const tabletGeo = new THREE.PlaneGeometry(0.46 * s, 0.72 * s)
    const order = centerOutOrder(count)

    for (let i = 0; i < count; i++) {
      const colIdx = order[i]
      const tx = count === 1 ? 0 : (colIdx / (count - 1) - 0.5) * spanW
      const slotId = tier.slotIds[i]

      place(pedGeo, darkWood, tx, rowY - 0.385 * s, rowZ - 0.02)
      place(bodyGeo, lacquerRed, tx, rowY, rowZ - 0.035)
      place(capGeo, goldTrim, tx, rowY + 0.405 * s, rowZ - 0.035)
      const plaque = place(tabletGeo, defaultTabletMat, tx, rowY, rowZ + 0.006, false)
      plaque.userData.graveId = slotId
      plaque.userData.isTempleTablet = true
      plaque.userData.generationLabel = tier.label
      plaques.push(plaque)
    }
  }

  // Decorative courtyard grass tufts along outer walls
  for (let i = 0; i < 80; i++) {
    const side = i % 2 ? -1 : 1
    grass.push([side * (wallX - 0.9 + 0.4 * Math.sin(i * 3.1)), 0, yardBackZ + 2 + (i % 20) * (yardDepth / 22)])
  }

  // Auto-framed camera views computed from exact FOV (41 deg) so ALL 14-15 generations fit cleanly on screen!
  const altarTotalH = Math.max(3.2, topTabletTopY - altarTopY + 1.2)
  const midAltarY = (altarTopY + topTabletTopY) * 0.52
  const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(41 / 2)) // ~0.374
  const distForHeight = (altarTotalH * 0.58) / tanHalfFov
  const distForWidth = (altarWidth * 0.56) / (tanHalfFov * 1.45)
  const fullAltarDist = Math.max(9.5, distForHeight, distForWidth)

  const dynamicViews = {
    overview: {
      position: [Math.max(13.5, hallHalfW * 1.45), Math.max(10.2, ridgeY + 2.2), Math.max(18.8, yardFrontZ + 4.5)],
      target: [0, midAltarY * 0.75, hallCenterZ],
    },
    gate: {
      position: [0.8, 2.7, 16.0],
      target: [0, Math.min(3.5, midAltarY), 1.5],
    },
    graves: {
      // Unobstructed panoramic view of ALL ancestral tablets from Đời 1 down to the latest generation
      position: [0, midAltarY + 0.8, altarCenterZ + fullAltarDist],
      target: [0, midAltarY, altarCenterZ],
    },
    screen: {
      // Close-up on Đời 1 (Thủy Tổ) at the top tier
      position: [0, topTabletTopY - 0.35, altarBackZ + 5.2],
      target: [0, topTabletTopY - 0.45, altarBackZ],
    },
  }

  function setAltarCutaway(open) {
    facadeCutawayGroup.visible = !open
  }

  return { altarUrnPosition, dynamicViews, setAltarCutaway }
}
