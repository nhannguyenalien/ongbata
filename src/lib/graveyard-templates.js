import * as THREE from 'three'
import {
  addDistantMountains,
  addDragonStairRail,
  addHangingLantern,
  addHueBalustrade,
  addHueLotusPond,
  addImperialFlowerPot,
  addPhoenixEaves,
  addStoneGuardian,
  addTwinDragonsCrest,
  createBatTrangPavingTexture,
  createHueGlazedTileTexture,
  createHueStoneTexture,
  createHueWallTexture,
} from './vietnamese-ornaments.js'

export const standardPlotViews = {
  overview: { position: [13.5, 11.2, 18.2], target: [0, 1.0, -1.0] },
  gate: { position: [0.6, 2.7, 16.5], target: [0, 2.1, 3.0] },
  graves: { position: [5.5, 4.5, 5.8], target: [0, 0.7, -2.5] },
  screen: { position: [0.5, 2.7, -2.5], target: [0, 2.2, -9.8] },
}

export const grandPlotViews = {
  overview: { position: [17.5, 14.2, 23.0], target: [0, 1.2, -1.5] },
  gate: { position: [0.8, 3.1, 20.5], target: [0, 2.4, 4.5] },
  graves: { position: [7.8, 5.5, 8.5], target: [0, 0.7, -2.5] },
  screen: { position: [0.6, 3.0, -4.8], target: [0, 2.4, -12.8] },
}

export function getStandardPlotGroundY(x, z, extraDepth = 0) {
  if (z >= 6.4 && z <= 9.6 && Math.abs(x) <= 1.4) return 0.16
  if (z <= -7.6 - extraDepth && Math.abs(x) <= 3.6) return 0.45
  if (z > -7.6 - extraDepth && z <= -6.6 - extraDepth && Math.abs(x) <= 1.8) {
    const t = THREE.MathUtils.clamp((-6.6 - extraDepth - z) / 1.0, 0, 1)
    return 0.02 + t * 0.43
  }
  return 0.02
}

export function getGrandPlotGroundY(x, z, extraDepth = 0) {
  if (z >= 8.6 && z <= 12.0 && Math.abs(x) <= 1.6) return 0.16
  if (z <= -10.5 - extraDepth && Math.abs(x) <= 4.4) return 0.52
  if (z > -10.5 - extraDepth && z <= -9.3 - extraDepth && Math.abs(x) <= 2.1) {
    const t = THREE.MathUtils.clamp((-9.3 - extraDepth - z) / 1.2, 0, 1)
    return 0.02 + t * 0.5
  }
  return 0.02
}

function makeStelePlaque(place, lines, x, y, z, width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 640
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#251715'
  ctx.fillRect(0, 0, 512, 640)
  ctx.strokeStyle = '#e0b34c'
  ctx.lineWidth = 12
  ctx.strokeRect(14, 14, 484, 612)
  ctx.lineWidth = 3
  ctx.strokeRect(28, 28, 456, 584)
  ctx.fillStyle = '#f8df8c'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const [text, py, size] of lines) {
    ctx.font = `bold ${size}px Georgia`
    ctx.fillText(text, 256, py, 430)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  place(new THREE.PlaneGeometry(width, height), new THREE.MeshStandardMaterial({ map, roughness: 0.55 }), x, y, z, false)
}

function addHueLanternPost(box, place, x, z, stone, gold, warmLight, obstacles) {
  box(0.5, 0.16, 0.5, x, 0.08, z, stone)
  box(0.24, 1.05, 0.24, x, 0.68, z, stone)
  box(0.46, 0.1, 0.46, x, 1.24, z, gold)
  box(0.3, 0.32, 0.3, x, 1.45, z, warmLight, false)
  box(0.6, 0.14, 0.6, x, 1.68, z, gold)
  place(new THREE.ConeGeometry(0.36, 0.28, 4), gold, x, 1.88, z)
  obstacles.push([x - 0.3, x + 0.3, z - 0.3, z + 0.3])
}

function addCypress(place, x, z, trunkMat, foliageMat, height = 3.4) {
  place(new THREE.CylinderGeometry(0.08, 0.14, 0.9, 8), trunkMat, x, 0.45, z)
  place(new THREE.ConeGeometry(0.64, height, 10), foliageMat, x, 0.8 + height / 2, z)
}

function buildHueImperialRoof(box, x, y, z, width, depth, imperialRoof, goldTrim) {
  for (const side of [-1, 1]) {
    const slope = box(width, 0.18, depth * 0.62, x, y, z + side * depth * 0.27, imperialRoof)
    slope.rotation.x = side * 0.34
  }
  box(width + 0.08, 0.2, 0.24, x, y + 0.32, z, goldTrim)
}

/**
 * Hue Imperial Royal Tomb style default-FREE 3D template: Khu mộ gia tộc Cung Đình Huế (16 mộ).
 */
export function buildStandardPlot({
  scene, box, place, sign, urn, reliefPanel, stone, trim, wood, obstacles, grass, grave, inscription, slotCount = 16,
}) {
  const numRows = Math.max(4, Math.ceil((Number(slotCount) || 16) / 4))
  const extraDepth = (numRows - 4) * 3.0
  const imperialWall = new THREE.MeshStandardMaterial({ map: createHueWallTexture(6, 1), roughness: 0.86 })
  const lacquerRed = new THREE.MeshStandardMaterial({ color: 0x8f1a1a, roughness: 0.42, metalness: 0.12 })
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xdfb04a, metalness: 0.52, roughness: 0.32 })
  const terracotta = new THREE.MeshStandardMaterial({ map: createBatTrangPavingTexture(11, 15), roughness: 0.9 })
  const walkway = new THREE.MeshStandardMaterial({ map: createHueStoneTexture(2, 12), roughness: 0.85 })
  const pine = new THREE.MeshStandardMaterial({ color: 0x2d5438, roughness: 0.92 })
  const warmGlow = new THREE.MeshStandardMaterial({ color: 0xffe082, emissive: 0x9b6414, emissiveIntensity: 0.5 })
  const imperialRoof = new THREE.MeshStandardMaterial({
    map: createHueGlazedTileTexture('gold'),
    roughness: 0.38,
    metalness: 0.22,
  })
  const redTile = new THREE.MeshStandardMaterial({
    map: createHueGlazedTileTexture('crimson'),
    roughness: 0.5,
  })

  addDistantMountains(scene)
  for (const side of [-1, 1]) {
    addImperialFlowerPot(scene, side * 3.5, 0, 10.7, 1.05)
    addImperialFlowerPot(scene, side * 2.55, 0, -6.5 - extraDepth, 1.0)
  }

  // Courtyard paving + central imperial stone walkway (auto-expands backward when > 16 graves)
  box(17.0, 0.28, 25.0 + extraDepth, 0, -0.18, 0.8 - extraDepth / 2, terracotta, false)
  box(2.9, 0.06, 24.0 + extraDepth, 0, -0.02, 0.8 - extraDepth / 2, walkway, false)

  // Hue Imperial yellow perimeter walls with crimson glazed tile coping
  for (const side of [-1, 1]) {
    const x = side * 8.1
    box(0.36, 1.05, 22.8 + extraDepth, x, 0.52, 0.4 - extraDepth / 2, imperialWall)
    box(0.5, 0.14, 23.0 + extraDepth, x, 1.1, 0.4 - extraDepth / 2, redTile)
    obstacles.push([x - 0.28, x + 0.28, -11.0 - extraDepth, 11.8])

    const wx = side * 5.2
    box(5.8, 1.05, 0.36, wx, 0.52, 11.7, imperialWall)
    box(6.0, 0.14, 0.5, wx, 1.1, 11.7, redTile)
    obstacles.push([wx - 2.9, wx + 2.9, 11.4, 12.0])
  }

  // Front Hue Imperial Gate (Cổng Cung Đình Huế: Ngói Hoàng Lưu Ly, Lưỡng Long Chầu Nguyệt, Nghê đá)
  for (const side of [-1, 1]) {
    const px = side * 2.25
    box(0.92, 0.28, 0.92, px, 0.14, 11.7, stone)
    box(0.7, 3.8, 0.7, px, 2.05, 11.7, lacquerRed)
    box(0.86, 0.16, 0.86, px, 4.02, 11.7, goldTrim)
    reliefPanel('/heritage-textures/dragon-pillar-relief.jpg', 0.54, 2.9, px, 2.05, 12.06)
    addStoneGuardian(scene, px, 4.1, 11.7, 1, 0.96)
    obstacles.push([px - 0.48, px + 0.48, 11.2, 12.2])
  }
  box(5.4, 1.1, 0.62, 0, 3.7, 11.7, lacquerRed)
  reliefPanel('/heritage-textures/dragon-phoenix-lintel.jpg', 3.6, 0.96, 0, 4.42, 12.04)
  sign(inscription || 'KHU MỘ GIA TỘC', 0, 3.65, 12.03, 3.9, 0.58)
  buildHueImperialRoof(box, 0, 5.15, 11.7, 6.2, 1.9, imperialRoof, goldTrim)
  addTwinDragonsCrest(scene, 0, 5.55, 11.7, 1.15)
  addPhoenixEaves(scene, 0, 5.25, 11.7, 3.0, 0.96)
  for (const lx of [-1.45, 1.45]) addHangingLantern(scene, lx, 3.25, 12.15, 0.85)

  // Half-Moon Lotus Pond & Hue Stone Bridge inside entrance
  addHueLotusPond(scene, 0, 8.0, 8.2, 2.8)
  obstacles.push([-4.4, -1.35, 6.5, 9.5])
  obstacles.push([1.35, 4.4, 6.5, 9.5])

  // Central bronze incense altar
  urn(5.8)

  // Hue stone lanterns flanking the central axis
  for (const side of [-1, 1]) {
    addHueLanternPost(box, place, side * 1.95, 5.4, stone, goldTrim, warmGlow, obstacles)
    addHueLanternPost(box, place, side * 1.95, -5.8, stone, goldTrim, warmGlow, obstacles)
  }

  // Raised Hue Imperial Stele Pavilion (Bi Đình Cung Đình Huế — auto-shifts back with extraDepth)
  const pavZ = -9.2 - extraDepth
  box(7.2, 0.44, 3.4, 0, 0.22, pavZ, stone)
  box(7.4, 0.08, 3.6, 0, 0.46, pavZ, trim)
  addHueBalustrade(scene, -3.5, -1.85, pavZ + 1.7, 0.48)
  addHueBalustrade(scene, 1.85, 3.5, pavZ + 1.7, 0.48)
  box(3.3, 0.22, 0.55, 0, 0.11, pavZ + 2.15, stone)
  box(3.3, 0.42, 0.55, 0, 0.21, pavZ + 1.65, stone)
  for (const side of [-1, 1]) {
    addDragonStairRail(scene, side * 1.78, pavZ + 2.4, pavZ + 1.6, 0.02, 0.46)
  }

  for (const sx of [-2.4, 2.4]) {
    for (const sz of [pavZ + 1.1, pavZ - 1.1]) {
      place(new THREE.CylinderGeometry(0.16, 0.18, 3.2, 14), lacquerRed, sx, 2.08, sz)
      obstacles.push([sx - 0.25, sx + 0.25, sz - 0.25, sz + 0.25])
    }
  }
  box(5.4, 0.28, 2.6, 0, 3.72, pavZ, lacquerRed)
  buildHueImperialRoof(box, 0, 4.18, pavZ, 6.2, 3.2, imperialRoof, goldTrim)
  addTwinDragonsCrest(scene, 0, 4.62, pavZ, 1.15)
  addPhoenixEaves(scene, 0, 4.25, pavZ, 3.0, 0.96)

  box(2.5, 2.75, 0.42, 0, 1.85, pavZ - 0.35, stone)
  makeStelePlaque(
    place,
    [
      ['KHU MỘ GIA TỘC', 135, 36],
      [inscription || 'GIA TỘC', 225, 44],
      ['UỐNG NƯỚC NHỚ NGUỒN', 345, 28],
      ['CÔNG ĐỨC TỔ TIÊN', 415, 28],
      ['MUÔN ĐỜI TƯỞNG NIỆM', 485, 26],
    ],
    0,
    1.88,
    pavZ - 0.12,
    2.1,
    2.45
  )
  obstacles.push([-1.4, 1.4, pavZ - 0.65, pavZ - 0.05])

  // Auto-expanding symmetrical graves (numRows x 4 columns)
  let id = 0
  const colXs = [-5.5, -3.25, 3.25, 5.5]
  for (let r = 0; r < numRows; r++) {
    const z = 3.6 - r * 3.0
    for (const x of colXs) {
      grave(x, z, ++id)
    }
  }
  return { extraDepth }

  for (const [cx, cz] of [
    [-9.2, 9.2], [9.2, 9.2], [-9.2, 2.2], [9.2, 2.2],
    [-9.2, -4.5], [9.2, -4.5], [-6.8, -11.6], [6.8, -11.6],
  ]) {
    addCypress(place, cx, cz, wood, pine, 3.5)
  }

  for (let i = 0; i < 90; i++) {
    const side = i % 2 ? -1 : 1
    grass.push([side * (8.7 + 0.7 * Math.sin(i * 2.7)), 0, -9.5 + (i % 22) * 1.0])
  }
}

/**
 * Hue Imperial Grand Royal Mausoleum style default-FREE 3D template: Khu lăng mộ đại tộc Cung Đình Huế (32 mộ).
 */
export function buildGrandPlot({
  scene, box, place, sign, urn, reliefPanel, stone, trim, wood, obstacles, grass, grave, inscription, slotCount = 32,
}) {
  const numRows = Math.max(4, Math.ceil((Number(slotCount) || 32) / 8))
  const extraDepth = (numRows - 4) * 3.6
  const imperialWall = new THREE.MeshStandardMaterial({ map: createHueWallTexture(8, 1), roughness: 0.86 })
  const lacquerRed = new THREE.MeshStandardMaterial({ color: 0x8f1a1a, roughness: 0.42, metalness: 0.12 })
  const goldTrim = new THREE.MeshStandardMaterial({ color: 0xdfb04a, metalness: 0.52, roughness: 0.32 })
  const terracotta = new THREE.MeshStandardMaterial({ map: createBatTrangPavingTexture(15, 18), roughness: 0.9 })
  const walkway = new THREE.MeshStandardMaterial({ map: createHueStoneTexture(2, 16), roughness: 0.85 })
  const pine = new THREE.MeshStandardMaterial({ color: 0x2c4f35, roughness: 0.92 })
  const warmGlow = new THREE.MeshStandardMaterial({ color: 0xffe082, emissive: 0x9b6414, emissiveIntensity: 0.5 })
  const imperialRoof = new THREE.MeshStandardMaterial({
    map: createHueGlazedTileTexture('gold'),
    roughness: 0.38,
    metalness: 0.22,
  })
  const redTile = new THREE.MeshStandardMaterial({
    map: createHueGlazedTileTexture('crimson'),
    roughness: 0.5,
  })

  addDistantMountains(scene)
  for (const side of [-1, 1]) {
    addImperialFlowerPot(scene, side * 3.6, 0, 13.7, 1.15)
    addImperialFlowerPot(scene, side * 3.0, 0, -9.2 - extraDepth, 1.1)
  }

  // Large terraced imperial courtyard (auto-expands backward when > 32 graves)
  box(25.2, 0.3, 30.8 + extraDepth, 0, -0.18, 0.8 - extraDepth / 2, terracotta, false)
  box(3.5, 0.06, 29.6 + extraDepth, 0, -0.02, 0.8 - extraDepth / 2, walkway, false)

  // Perimeter Hue Imperial yellow walls
  for (const side of [-1, 1]) {
    const x = side * 12.1
    box(0.4, 1.15, 29.0 + extraDepth, x, 0.58, 0.4 - extraDepth / 2, imperialWall)
    box(0.54, 0.14, 29.2 + extraDepth, x, 1.2, 0.4 - extraDepth / 2, redTile)
    obstacles.push([x - 0.3, x + 0.3, -14.2 - extraDepth, 15.0])

    const wx = side * 7.4
    box(9.4, 1.15, 0.4, wx, 0.58, 14.8, imperialWall)
    box(9.6, 0.14, 0.54, wx, 1.2, 14.8, redTile)
    obstacles.push([wx - 4.7, wx + 4.7, 14.5, 15.1])
  }

  // Grand Hue Triple-Bay Entrance Gate (Cổng Tam Quan Cung Đình Huế 2 tầng mái Hoàng Lưu Ly)
  for (const side of [-1, 1]) {
    const innerX = side * 2.5
    box(0.98, 0.28, 0.98, innerX, 0.14, 14.8, stone)
    box(0.76, 4.5, 0.76, innerX, 2.4, 14.8, lacquerRed)
    box(0.92, 0.18, 0.92, innerX, 4.72, 14.8, goldTrim)
    reliefPanel('/heritage-textures/dragon-pillar-relief.jpg', 0.58, 3.4, innerX, 2.35, 15.19)
    obstacles.push([innerX - 0.5, innerX + 0.5, 14.3, 15.3])

    const outerX = side * 4.4
    box(0.82, 0.24, 0.82, outerX, 0.12, 14.8, stone)
    box(0.62, 3.2, 0.62, outerX, 1.7, 14.8, imperialWall)
    reliefPanel('/heritage-textures/dragon-pillar-relief.jpg', 0.48, 2.4, outerX, 1.7, 15.12)
    buildHueImperialRoof(box, outerX, 3.45, 14.8, 2.2, 1.4, imperialRoof, goldTrim)
    addStoneGuardian(scene, outerX, 3.85, 14.8, 1, 0.92)
    obstacles.push([outerX - 0.45, outerX + 0.45, 14.3, 15.3])
  }
  box(5.8, 1.15, 0.66, 0, 4.2, 14.8, lacquerRed)
  reliefPanel('/heritage-textures/dragon-phoenix-lintel.jpg', 4.1, 1.08, 0, 5.02, 15.16)
  sign(inscription || 'KHU LĂNG MỘ ĐẠI TỘC', 0, 4.15, 15.16, 4.5, 0.68)
  buildHueImperialRoof(box, 0, 5.85, 14.8, 7.0, 2.1, imperialRoof, goldTrim)
  addTwinDragonsCrest(scene, 0, 6.28, 14.8, 1.38)
  addPhoenixEaves(scene, 0, 5.95, 14.8, 3.4, 1.15)
  for (const lx of [-1.6, 1.6]) addHangingLantern(scene, lx, 3.65, 15.25, 0.92)

  // Grand Half-Moon Lotus Pond & Hue Stone Bridge
  addHueLotusPond(scene, 0, 10.3, 10.2, 3.2)
  obstacles.push([-5.4, -1.4, 8.6, 12.0])
  obstacles.push([1.4, 5.4, 8.6, 12.0])

  // Central bronze urn & lanterns
  urn(7.6)
  for (const side of [-1, 1]) {
    addHueLanternPost(box, place, side * 2.25, 7.2, stone, goldTrim, warmGlow, obstacles)
    addHueLanternPost(box, place, side * 2.25, -0.5, stone, goldTrim, warmGlow, obstacles)
    addHueLanternPost(box, place, side * 2.25, -8.5, stone, goldTrim, warmGlow, obstacles)
  }

  // Grand Hue Imperial Stele Pavilion (Bi Đình Đại Tộc — auto-shifts back with extraDepth)
  const pavZ = -12.4 - extraDepth
  box(8.8, 0.52, 4.0, 0, 0.26, pavZ, stone)
  box(9.0, 0.08, 4.2, 0, 0.54, pavZ, trim)
  addHueBalustrade(scene, -4.3, -2.15, pavZ + 2.0, 0.56)
  addHueBalustrade(scene, 2.15, 4.3, pavZ + 2.0, 0.56)
  box(4.0, 0.24, 0.6, 0, 0.12, pavZ + 2.55, stone)
  box(4.0, 0.48, 0.6, 0, 0.24, pavZ + 2.0, stone)
  for (const side of [-1, 1]) {
    addDragonStairRail(scene, side * 2.1, pavZ + 2.85, pavZ + 1.9, 0.02, 0.54)
  }

  for (const sx of [-3.1, 3.1]) {
    for (const sz of [pavZ + 1.3, pavZ - 1.3]) {
      place(new THREE.CylinderGeometry(0.18, 0.21, 3.6, 16), lacquerRed, sx, 2.35, sz)
      obstacles.push([sx - 0.28, sx + 0.28, sz - 0.28, sz + 0.28])
    }
  }
  box(6.8, 0.34, 3.0, 0, 4.25, pavZ, lacquerRed)
  buildHueImperialRoof(box, 0, 4.78, pavZ, 7.8, 3.8, imperialRoof, goldTrim)
  addTwinDragonsCrest(scene, 0, 5.26, pavZ, 1.38)
  addPhoenixEaves(scene, 0, 4.86, pavZ, 3.8, 1.15)

  box(3.0, 3.1, 0.46, 0, 2.12, pavZ - 0.45, stone)
  makeStelePlaque(
    place,
    [
      ['KHU LĂNG MỘ ĐẠI TỘC', 130, 34],
      [inscription || 'ĐẠI TỘC', 220, 44],
      ['TỔ TÔNG CÔNG ĐỨC', 340, 28],
      ['THIÊN NIÊN THỊNH', 410, 28],
      ['TỬ HIẾU TÔN HIỀN', 485, 26],
    ],
    0,
    2.15,
    pavZ - 0.2,
    2.5,
    2.85
  )
  obstacles.push([-1.6, 1.6, pavZ - 0.75, pavZ - 0.15])

  // Auto-expanding symmetrical graves (numRows x 8 columns)
  let id = 0
  const colXs = [-9.8, -7.5, -5.2, -2.9, 2.9, 5.2, 7.5, 9.8]
  for (let r = 0; r < numRows; r++) {
    const z = 4.8 - r * 3.6
    for (const x of colXs) {
      grave(x, z, ++id)
    }
  }
  return { extraDepth }

  for (const [cx, cz] of [
    [-13.4, 12], [13.4, 12], [-13.4, 4.5], [13.4, 4.5],
    [-13.4, -3], [13.4, -3], [-13.4, -10.5], [13.4, -10.5],
    [-8.5, -15.2], [8.5, -15.2],
  ]) {
    addCypress(place, cx, cz, wood, pine, 3.9)
  }

  for (let i = 0; i < 120; i++) {
    const side = i % 2 ? -1 : 1
    grass.push([side * (12.7 + 0.8 * Math.sin(i * 3.2)), 0, -13.0 + (i % 26) * 1.05])
  }
}
