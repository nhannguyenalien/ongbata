import * as THREE from 'three'

export const clanPlotViews = {
  overview: { position: [11, 11.6, 16], target: [0, .3, .1] },
  gate: { position: [1.0, 2.35, 15.4], target: [0, 1.5, 4] },
  graves: { position: [4.2, 4.9, 5.8], target: [0, .7, -2.8] },
  screen: { position: [.85, 2.6, -.55], target: [0, 1.7, -8] },
}

export function buildClanPlot({
  box, place, photo, sign, molding, wall, grave, urn, stone, trim, paving,
  earth, slate, obstacles, grass, inscription,
}) {
  const redTile = new THREE.MeshStandardMaterial({ color: 0xa33137, roughness: .92 })
  const agedStone = new THREE.MeshStandardMaterial({ color: 0x626965, roughness: .88 })
  const paleStone = new THREE.MeshStandardMaterial({ color: 0xa3a398, roughness: .9 })
  const round = new THREE.SphereGeometry(1, 10, 8)
  function sculpt(material, x, y, z, w, h, d) {
    const part = place(round, material, x, y, z)
    part.scale.set(w, h, d)
  }

  box(17.3, .38, 26.5, 0, -.28, 1.5, earth, false)
  box(10.8, .22, 23.1, 0, -.12, 2.5, paving, false)
  for (const side of [-1, 1]) {
    const x = side * 4.7
    box(.32, .71, 15.4, x, .355, -.9, stone)
    box(.42, .10, 15.4, x, .754, -.9, trim)
    obstacles.push([x - .21, x + .21, -8.6, 6.8])
    const outer = side * 4.66
    box(.53, 1.05, .53, outer, .525, 6.85, stone)
    box(.68, .14, .70, outer, 1.09, 6.85, trim)

    const pillarX = side * 2.44
    box(.95, 3.54, .99, pillarX, 1.77, 6.8, stone)
    box(1.03, .12, 1.07, pillarX, 3.34, 6.8, trim)
    box(1.15, .13, 1.19, pillarX, 3.52, 6.8, trim)
    box(1.25, .12, 1.29, pillarX, 3.64, 6.8, trim)
    photo(side < 0 ? 'clan-couplet-left' : 'clan-couplet-right', .36, 2.52, pillarX, 1.78, 7.301)
    obstacles.push([pillarX - .49, pillarX + .49, 6.29, 7.32])
    const wingX = side * 3.54
    box(1.27, .72, .33, wingX, .36, 6.8, stone)
    box(1.28, .085, .39, wingX, .75, 6.8, trim)
    photo('bonsai', .69, .52, wingX, .34, 6.974)
    obstacles.push([wingX - .64, wingX + .64, 6.63, 6.98])

    // Seated stone guardian with paws, raised tail, curled mane and muzzle.
    box(.52, .075, .53, pillarX, 3.735, 6.8, agedStone)
    sculpt(agedStone, pillarX, 3.94, 6.78, .18, .22, .18)
    sculpt(agedStone, pillarX, 4.17, 6.84, .205, .20, .16)
    sculpt(paleStone, pillarX, 4.135, 6.985, .124, .07, .075)
    for (const paw of [-1, 1]) {
      sculpt(paleStone, pillarX + paw * .116, 3.80, 6.94, .09, .06, .12)
      sculpt(agedStone, pillarX + paw * .102, 3.94, 6.92, .055, .16, .055)
    }
    for (let i = 0; i < 9; i++) {
      const angle = i * Math.PI * 2 / 9
      sculpt(agedStone, pillarX + .17 * Math.cos(angle), 4.19 + .16 * Math.sin(angle), 6.927, .067, .066, .077)
    }
    molding([[pillarX + .10, 3.83, 6.68], [pillarX + .24, 3.91, 6.64], [pillarX + .25, 4.09, 6.69]], .036, agedStone)
  }

  urn(6.92)
  box(1.18, .16, 1.18, 0, .07, 8.15, trim)
  obstacles.push([-.59, .59, 7.56, 8.74])
  const profile = Array.from({ length: 19 }, (_, i) => {
    const x = (i - 9) * .49
    const arch = Math.sqrt(Math.max(0, 1 - (x / 3.65) ** 2))
    return [x, 2.17 + arch * .97]
  })
  wall(-4.41, 4.41, -8.6, profile, .40)
  molding(profile.map(([x, y]) => [x, y - .15, -8.187]), .031, trim)
  for (const side of [-1, 1]) {
    const x = side * 4.14
    box(.44, 2.70, .54, x, 1.35, -8.38, stone)
    box(.61, .12, .65, x, 2.69, -8.38, trim)
    sculpt(redTile, x, 2.89, -8.38, .13, .19, .13)
    photo(side < 0 ? 'clan-crane-left' : 'clan-crane-right', .52, 1.56, side * 1.95, 1.68, -8.191)
  }
  box(1.50, 1.94, .04, 0, 1.73, -8.177, slate)
  const plaque = document.createElement('canvas')
  plaque.width = 384
  plaque.height = 512
  const ink = plaque.getContext('2d')
  ink.fillStyle = '#c8c8bd'
  ink.fillRect(0, 0, plaque.width, plaque.height)
  ink.strokeStyle = '#4e5350'
  ink.lineWidth = 4
  ink.strokeRect(11, 11, 362, 490)
  ink.strokeRect(20, 20, 344, 472)
  ink.fillStyle = '#303633'
  ink.textAlign = 'center'
  const lines = [
    ['KHU MỘ', 106, 37],
    [inscription, 163, 37],
    ['ĐỆ TAM PHÁI · ĐỆ NHỊ CHI', 227, 26],
    ['HỆ I', 273, 28],
    ['THANH QUÝT · ĐIỆN THẮNG', 354, 23],
    ['ĐIỆN BÀN · QUẢNG NAM', 397, 23],
  ]
  for (const [label, y, size] of lines) {
    ink.font = `bold ${size}px Georgia`
    ink.fillText(label, 192, y, 315)
  }
  const map = new THREE.CanvasTexture(plaque)
  map.colorSpace = THREE.SRGBColorSpace
  place(new THREE.PlaneGeometry(1.38, 1.81), new THREE.MeshStandardMaterial({ map, roughness: .86 }), 0, 1.73, -8.15, false)

  let id = 0
  for (const [z, columns] of [[3.7, [-3.4, -1.7, 0, 1.72, 3.43]], [-.02, [-3.4, -1.7, 0, 1.72, 3.43]], [-4.2, [.67, 2.67]]]) {
    for (const x of columns) grave(x, z, ++id)
  }
  const shrineX = -2.62
  grave(shrineX, -5.48, ++id)
  for (const side of [-1, 1]) {
    box(.20, 1.21, .83, shrineX + side * .55, .69, -4.3, stone)
    box(.28, .1, .94, shrineX + side * .55, 1.25, -4.3, trim)
  }
  box(1.39, .25, 1.02, shrineX, 1.36, -4.3, stone)
  box(1.03, .32, .77, shrineX, 1.91, -4.3, stone)
  sign('1995', shrineX, 1.94, -3.908, .72, .245)
  for (const [y, width, halfDepth, rise] of [[1.51, 1.67, .58, .29], [2.09, 1.28, .46, .25]]) {
    box(width, .10, halfDepth * 2, shrineX, y, -4.3, trim)
    for (const side of [-1, 1]) {
      const slope = box(width - .12, .065, Math.hypot(halfDepth, rise), shrineX, y + rise / 2, -4.3 + side * halfDepth / 2, redTile)
      slope.rotation.x = side * Math.atan2(rise, halfDepth)
      for (let x = -.5 * width + .17; x < .5 * width - .11; x += .14) {
        molding([[shrineX + x, y + .058, -4.3 + side * halfDepth], [shrineX + x, y + rise + .043, -4.3]], .036, redTile)
      }
    }
  }
  obstacles.push([shrineX - .81, shrineX + .81, -4.89, -3.69])

  for (let i = 0; i < 195; i++) {
    const side = i % 2 ? -1 : 1
    grass.push([side * (3.9 + 1.23 * Math.sin(i * 4.04) ** 2), 0, -8.1 + 20 * Math.sin(i * 3.16) ** 2])
  }
  for (const [x, z] of [[-6.6, 6], [6.0, 4.5], [6.1, -1.7], [6.7, -6.2], [-3.1, -10.4], [3.3, -11]]) {
    box(2.6, .16, 2.0, x, -.08, z, earth)
    for (let i = 0; i < 10; i++) grass.push([x + Math.sin(i * 3) * 1.25, 0, z + Math.sin(i * 4)])
  }
  // Anonymous silhouettes of the surrounding cemetery seen through the gate.
  for (const [x, z, height] of [[-7.2, 5, 2.2], [-7, .3, 1.4], [-6.7, -4.4, 2.25], [-7.2, -8, 1.6], [6.8, -4.5, 1.45], [7.4, -8.2, 2.1], [3.6, -11.8, 1.6], [-2.2, -12.6, 1.8]]) {
    box(1.7, .18, 2.65, x, -.01, z, paleStone)
    box(1.47, .44, 2.35, x, .27, z, agedStone)
    box(1.51, .09, 2.39, x, .53, z, paleStone)
    box(1.04, height - .46, .32, x, (height + .46) / 2, z + .88, paleStone)
    box(.80, height - .75, .026, x, (height + .49) / 2, z + 1.05, agedStone)
    box(1.14, .12, .43, x, height, z + .88, paleStone)
  }
}
