import { plotContributionLink } from '../../lib/contributions.js'
import * as THREE from 'three'
import { buildClanPlot, clanPlotViews } from './graveyard-clan-plot.js'
import { buildTemple, getTempleGroundY, templeViews } from './graveyard-temple.js'
import {
  buildStandardPlot,
  standardPlotViews,
  getStandardPlotGroundY,
  buildGrandPlot,
  grandPlotViews,
  getGrandPlotGroundY,
} from './graveyard-templates.js'
import { createWalker } from './graveyard-walk.js'
import { addCourtyardPlumerias } from './graveyard-plumeria.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

const graveyardViews = {
  overview: { position: [16, 14, 25], target: [0, 0, 0] },
  gate: { position: [3.6, 3.7, 23], target: [0, 2, 9] },
  graves: { position: [8, 3.4, 10], target: [1, .25, -1] },
  screen: { position: [6, 4, 1], target: [0, 1.5, -10] },
}

function buildScene(scene, { inscription, rows, kind, slotCount }, redraw) {
  const isClanPlot = kind === 'clan-plot'
  const ready = new THREE.TextureLoader()
  const obstacles = []
  const plaques = []
  const urnTargets = []
  let mainUrnPosition = null
  let extraDepth = 0
  const grass = []
  function texture(name) {
    const map = ready.load(`/heritage-textures/${name}.webp`, redraw, undefined, () => {})
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    return map
  }
  function loadImageTexture(path) {
    const map = ready.load(path, redraw, undefined, () => {})
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    return map
  }
  function reliefPanel(path, width, height, x, y, z) {
    const material = new THREE.MeshStandardMaterial({ map: loadImageTexture(path), roughness: 0.52, metalness: 0.18 })
    return place(new THREE.PlaneGeometry(width, height), material, x, y, z, false)
  }
  function photo(name, width, height, x, y, z) {
    const material = new THREE.MeshStandardMaterial({ map: texture(name), roughness: .9 })
    return place(new THREE.PlaneGeometry(width, height), material, x, y, z, false)
  }
  const concrete = texture('concrete')
  concrete.wrapS = concrete.wrapT = THREE.MirroredRepeatWrapping
  concrete.repeat.set(7, 8)
  const plaster = texture('plaster')
  const stone = new THREE.MeshStandardMaterial({ color: isClanPlot ? 0xdfbc8d : 0xd9cfb2, map: plaster, roughness: .96 })
  const trim = new THREE.MeshStandardMaterial({ color: 0xf1e8d0, map: plaster, roughness: .84 })
  const bronze = new THREE.MeshStandardMaterial({ color: 0x927144, metalness: .35 })
  const slate = new THREE.MeshStandardMaterial({ color: 0x283535 })
  const tile = new THREE.MeshStandardMaterial({ color: 0x592531 })
  const red = new THREE.MeshStandardMaterial({ color: 0x853d47 })
  const earth = new THREE.MeshStandardMaterial({ color: 0x554f37 })
  const paving = new THREE.MeshStandardMaterial({ map: concrete, roughness: 1 })
  const lawn = new THREE.MeshStandardMaterial({ color: 0x647654 })
  const leaves = [0x405f3e, 0x668050, 0x849457].map((color) => new THREE.MeshStandardMaterial({ color }))
  const wood = new THREE.MeshStandardMaterial({ color: 0x625041 })
  const unitBox = new THREE.BoxGeometry(1, 1, 1)
  const crown = new THREE.IcosahedronGeometry(1, 1)

  function place(geometry, material, x, y, z, shadows = true) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(x, y, z)
    mesh.castShadow = shadows
    mesh.receiveShadow = true
    scene.add(mesh)
    return mesh
  }

  function box(w, h, d, x, y, z, material, shadows) {
    const mesh = place(unitBox, material, x, y, z, shadows)
    mesh.scale.set(w, h, d)
    return mesh
  }

  function sign(label, x, y, z, width, height) {
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = 160
    const context = canvas.getContext('2d')
    context.fillStyle = '#ead9b6'
    context.fillRect(0, 0, 768, 160)
    context.strokeStyle = '#8c4140'
    context.lineWidth = 6
    context.strokeRect(10, 10, 748, 140)
    context.fillStyle = '#672d33'
    context.font = 'bold 69px Georgia'
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(label, 384, 84, 718)
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    place(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map }), x, y, z, false)
  }

  function column(x, z, height, panel = x < 0 ? 'column-left' : 'column-right') {
    obstacles.push([x - .35, x + .35, z - .35, z + .35])
    box(.79, .22, .77, x, .11, z, tile)
    box(.68, .35, .65, x, .34, z, trim)
    box(.52, height, .52, x, height / 2, z, stone)
    box(.31, height * .77, .04, x, height * .47, z + .27, slate)
    photo(panel, .31, height * .77, x, height * .47, z + .296)
    box(.68, .17, .64, x, height, z, trim)
  }

  function molding(points, radius, material) {
    return place(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 24, radius, 6), material, 0, 0, 0)
  }

  function roof(x, y, z, width) {
    for (const side of [-1, 1]) {
      const slope = box(width, .15, .85, x, y, z + side * .38, tile)
      slope.rotation.x = side * .31
      for (let dx = -width / 2 + .10; dx < width / 2; dx += .17) {
        const rib = box(.135, .065, .82, x + dx, y + .078, z + side * .38, red)
        rib.rotation.x = side * .31
        for (const dz of [.25, .45, .65]) {
          const lip = box(.15, .05, .035, x + dx, y + .18 - dz * .31, z + side * dz, tile)
          lip.rotation.x = side * .31
        }
      }
    }
    box(width, .12, .15, x, y + .22, z, tile)
    for (const side of [-1, 1]) {
      const edge = x + side * width * .46
      molding([[edge - side * .43, y + .22, z], [edge, y + .31, z], [edge + side * .21, y + .61, z], [edge, y + .70, z], [edge - side * .08, y + .49, z]], .047, trim)
      molding([[edge - side * .25, y + .31, z], [edge - side * .20, y + .56, z], [edge - side * .40, y + .72, z]], .037, trim)
    }
    if (width > 4) {
      for (const side of [-1, 1]) molding([[x, y + .23, z], [x + side * .27, y + .49, z], [x + side * .14, y + .75, z], [x + side * .34, y + .87, z]], .065, trim)
    }
  }

  function wall(start, end, z, profile, depth) {
    const shape = new THREE.Shape()
    shape.moveTo(start, 0)
    shape.lineTo(end, 0)
    for (const [x, y] of [...profile].reverse()) shape.lineTo(x, y)
    shape.closePath()
    place(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }), stone, 0, 0, z)
    molding(profile.map(([x, y]) => [x, y, z + depth / 2]), .055, trim)
    obstacles.push([start, end, z, z + depth])
  }

  const plaqueCanvas = document.createElement('canvas')
  plaqueCanvas.width = 128
  plaqueCanvas.height = 192
  const ink = plaqueCanvas.getContext('2d')
  ink.fillStyle = '#151817'
  ink.fillRect(0, 0, 128, 192)
  ink.strokeStyle = '#b8a776'
  ink.strokeRect(5, 5, 118, 182)
  ink.strokeRect(9, 9, 110, 174)
  const plaqueMap = new THREE.CanvasTexture(plaqueCanvas)
  plaqueMap.colorSpace = THREE.SRGBColorSpace
  const plaqueMaterial = new THREE.MeshStandardMaterial({ map: plaqueMap, roughness: .51 })
  const plaqueGeo = new THREE.PlaneGeometry(.59, .69)
  const head = new THREE.Shape()
  head.moveTo(-.40, 0)
  head.lineTo(.40, 0)
  head.lineTo(.40, .91)
  head.quadraticCurveTo(.40, 1.02, .28, 1.02)
  head.lineTo(-.28, 1.02)
  head.quadraticCurveTo(-.40, 1.02, -.40, .91)
  head.closePath()
  const headGeo = new THREE.ExtrudeGeometry(head, { depth: .29, bevelSize: .025, bevelThickness: .025, bevelSegments: 1 })

  function grave(x, z, id) {
    box(1.35, .12, 2.82, x, .075, z, trim)
    box(1.23, .52, 2.62, x, .34, z, stone)
    box(1.27, .10, 2.65, x, .63, z, trim)
    box(.65, .02, 2.07, x, .69, z - .15, earth)
    for (const side of [-1, 1]) {
      box(.21, .11, 2.43, x + side * .44, .73, z - .05, trim)
      box(.047, .023, 2.32, x + side * .34, .72, z - .08, earth, false)
    }
    box(.87, .10, .18, x, .76, z - 1.17, trim)
    place(headGeo, stone, x, .15, z + .93)
    const plaque = place(plaqueGeo, plaqueMaterial, x, .74, z + 1.252, false)
    plaque.userData.graveId = id
    plaques.push(plaque)
    obstacles.push([x - .675, x + .675, z - 1.41, z + 1.41])
    for (let i = 0; i < 5; i++) grass.push([x + .25 * Math.sin(id * 6 + i), .71, z + .81 * Math.cos(id * 3 + i * 2)])
  }

  function urn(urnZ) {
    box(1.76, .16, 1.44, 0, .08, urnZ, new THREE.MeshStandardMaterial({ color: 0xb76c37 }))
    obstacles.push([-.88, .88, urnZ - .72, urnZ + .72])
    place(new THREE.CylinderGeometry(.48, .54, .17, 28), trim, 0, .23, urnZ)
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 2 / 3 + Math.PI / 2
      const x = Math.cos(angle) * .31
      const z = urnZ + Math.sin(angle) * .31
      molding([[x * 1.16, .31, urnZ + (z - urnZ) * 1.16], [x * .76, .46, z], [x, .70, z]], .072, trim)
    }
    const urnProfile = [[.12, .59], [.29, .61], [.47, .72], [.56, .91], [.50, 1.04], [.39, 1.16], [.45, 1.23], [.51, 1.26], [.51, 1.33], [.43, 1.33], [.39, 1.21], [.21, .95]]
    const urnBody = place(new THREE.LatheGeometry(urnProfile.map(([r, y]) => new THREE.Vector2(r, y)), 36), trim, 0, 0, urnZ)
    const ashBowl = place(new THREE.CylinderGeometry(.41, .39, .025, 28), earth, 0, 1.24, urnZ)
    urnTargets.push(urnBody, ashBowl)
    mainUrnPosition = new THREE.Vector3(0, 1.24, urnZ)
    for (const side of [-1, 1]) {
      molding([[side * .38, 1.18, urnZ], [side * .69, 1.27, urnZ], [side * .72, 1.12, urnZ], [side * .53, .92, urnZ]], .073, trim)
      grass.push([side * .19, 1.24, urnZ])
    }
  }

  box(170, .4, 170, 0, -.62, 0, lawn, false)
  let altarUrnPosition = null
  let templeTiers = null
  let setTierLabel = null
  if (kind === 'temple') {
    const templeRes = buildTemple({
      scene, box, place, sign, molding, roof, urn, reliefPanel, stone, trim, earth,
      slate, wood, red, tile, bronze, obstacles, grass, plaques, urnTargets, inscription, slotCount,
    })
    altarUrnPosition = templeRes?.altarUrnPosition || null
    templeTiers = templeRes?.templeTiers || null
    setTierLabel = templeRes?.setTierLabel || null
  } else if (kind === 'standard-plot') {
    const res = buildStandardPlot({
      scene, box, place, sign, roof, urn, reliefPanel, stone, trim, earth, wood, tile, obstacles, grass, grave, inscription, slotCount,
    })
    extraDepth = res?.extraDepth || 0
  } else if (kind === 'grand-plot') {
    const res = buildGrandPlot({
      scene, box, place, sign, roof, urn, reliefPanel, stone, trim, earth, wood, tile, obstacles, grass, grave, inscription, slotCount,
    })
    extraDepth = res?.extraDepth || 0
  } else if (isClanPlot) {
    buildClanPlot({ box, place, photo, sign, molding, wall, grave, urn, stone, trim, paving, earth, slate, obstacles, grass, inscription })
  } else {
    box(23.5, .30, 32, 0, -.16, 4.5, paving, false)
    addCourtyardPlumerias(scene, obstacles)
    for (const x of [-10.35, 10.35]) {
      box(.32, .69, 22, x, .335, 0, stone)
      box(.42, .075, 22, x, .69, 0, trim)
      obstacles.push([x - .21, x + .21, -11, 11])
    }
    const front = [[3.8, .99], [4.2, 1.02], [4.65, .91], [5.25, .61], [6, .49], [10.45, .49]]
    wall(3.8, 10.45, 10.61, front, .32)
    wall(-10.45, -3.8, 10.61, front.map(([x, y]) => [-x, y]).reverse(), .32)
    for (const x of [-4.28, 4.28]) photo('bonsai', .67, .59, x, .49, 10.94)

    for (const x of [-2.05, 2.05]) column(x, 10.8, 4.45)
    for (const x of [-3.58, 3.58]) {
      column(x, 10.8, 2.94)
      roof(x, 3.09, 10.8, 1.84)
    }
    box(4.62, .90, .59, 0, 4.16, 10.8, stone)
    photo('lintel', 3.59, .90, 0, 4.17, 11.111)
    roof(0, 4.74, 10.8, 5.28)

    urn(11.95)

    let id = 0
    rows.forEach((row, index) => {
      const z = 6.64 - index * 4.60
      row.forEach((x) => grave(x, z, ++id))
    })

    wall(-10.5, 10.5, -11, [[-10.5, 1.28], [-9.6, 1.43], [-4.35, 2.77], [-4.03, 2.77], [-3.91, 2.56], [3.91, 2.56], [4.03, 2.77], [4.35, 2.77], [9.6, 1.43], [10.5, 1.28]], .50)
    wall(-3.52, 3.52, -10.95, [[-3.52, 2.63], [-3.5, 2.86], [-3.35, 3.01], [-2.72, 3.14], [-1.5, 3.23], [0, 3.27], [1.5, 3.23], [2.72, 3.14], [3.35, 3.01], [3.5, 2.86], [3.52, 2.63]], .57)
    for (const x of [-4.15, 4.15]) {
      column(x, -10.39, 3.10)
      const cap = place(crown, tile, x, 3.27, -10.39)
      cap.scale.set(.15, .21, .15)
    }
    for (const x of [-3.03, -1.93, 1.93, 3.03]) {
      box(.88, 1.82, .07, x, 1.64, -10.34, trim)
      photo(x < 0 ? 'relief-left' : 'relief-right', .75, 1.66, x, 1.64, -10.29)
    }
    box(1.55, 1.98, .05, 0, 1.68, -10.34, red)
    box(1.38, 1.82, .05, 0, 1.68, -10.30, trim)
    sign(inscription, 0, 2.22, -10.27, 1.34, .39)
    for (const y of [1.92, 1.78, 1.64, 1.50, 1.36, 1.22]) box(.92, .02, .012, 0, y, -10.27, slate, false)

    for (let i = 0; i < 128; i++) {
      const side = i % 2 === 0 ? 1 : -1
      grass.push([side * (10.46 + .75 * Math.sin(i * 12)), 0, Math.sin(i * 5.7) * 14])
    }
  }
  const tuft = new THREE.ConeGeometry(.026, .43, 3)
  const stems = new THREE.InstancedMesh(tuft, new THREE.MeshStandardMaterial({ color: 0x6e7245 }), grass.length * 5)
  const blade = new THREE.Object3D()
  for (const [index, [x, y, z]] of grass.entries()) {
    for (let n = 0; n < 5; n++) {
      const angle = index * 2.4 + n * 1.27
      const sway = .09 + .07 * Math.sin(angle * 3)
      blade.position.set(x + Math.cos(angle) * sway, y + .14, z + Math.sin(angle) * sway)
      blade.rotation.set(.47 * Math.cos(angle), angle, .47 * Math.sin(angle))
      blade.scale.set(1, .46 + .88 * Math.abs(Math.sin(angle)), 1)
      blade.updateMatrix()
      stems.setMatrixAt(index * 5 + n, blade.matrix)
    }
  }
  stems.receiveShadow = true
  scene.add(stems)

  const trees = [[-16, -8], [-20, 3], [15, -4], [19, 3], [9, -16], [-8, -17], [6, -22], [-16, -20], [15, -19], [-24, -14]]
  trees.forEach(([x, z], index) => {
    place(new THREE.CylinderGeometry(.09, .24, 2.6, 9), wood, x, .9, z)
    for (let layer = 0; layer < 14; layer++) {
      const angle = index + layer * 2.4
      const radius = .42 + (layer % 5) * .24
      const canopy = place(crown, leaves[layer % 3], x + Math.cos(angle) * radius, 2.4 + (layer % 6) * .22, z + Math.sin(angle) * radius)
      canopy.scale.set(.88, .63 + layer % 3 * .13, .78)
      canopy.rotation.y = angle
    }
  })
  return { obstacles, plaques, urnTargets, mainUrnPosition, altarUrnPosition, templeTiers, setTierLabel, extraDepth }
}

export function mountGraveyard(container, content, model, initialGrave, graveMembers) {
  const touchDevice = window.matchMedia('(pointer: coarse)').matches
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, touchDevice ? 1.35 : 1.75))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.2
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true
  container.append(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0xd9cdb8)
  scene.fog = new THREE.Fog(0xd9cdb8, 30, 82)
  const hemiLight = new THREE.HemisphereLight(0xfff1dc, 0x8b755b, 1.95)
  scene.add(hemiLight)
  const sun = new THREE.DirectionalLight(0xffdca8, 2.75)
  sun.position.set(-16, 18, 12)
  sun.castShadow = true
  const shadowSize = touchDevice ? 1024 : 2048
  sun.shadow.mapSize.set(shadowSize, shadowSize)
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, far: 65 })
  sun.shadow.normalBias = .045
  scene.add(sun)

  const LIGHTING_MOODS = {
    dawn: {
      label: '🌅 Bình minh ấm',
      fog: 0xdfcfb9,
      hemiSky: 0xffe8c8,
      hemiGround: 0x7f6b56,
      hemiInt: 1.85,
      sunColor: 0xffc987,
      sunInt: 2.85,
      sunPos: [-18, 13, 14],
      skyLow: [0.95, 0.78, 0.62],
      skyHigh: [0.33, 0.49, 0.72],
      cloudTint: [0.99, 0.90, 0.80],
    },
    day: {
      label: '☀️ Ban ngày sáng',
      fog: 0xc2d5e2,
      hemiSky: 0xeef6ff,
      hemiGround: 0x827661,
      hemiInt: 2.0,
      sunColor: 0xffe9cc,
      sunInt: 2.65,
      sunPos: [-13, 22, 10],
      skyLow: [0.68, 0.80, 0.87],
      skyHigh: [0.22, 0.46, 0.73],
      cloudTint: [0.98, 0.98, 1.0],
    },
    sunset: {
      label: '🌇 Chiều tà trang nghiêm',
      fog: 0xc99c80,
      hemiSky: 0xffb98a,
      hemiGround: 0x5b463d,
      hemiInt: 1.55,
      sunColor: 0xff9352,
      sunInt: 3.0,
      sunPos: [20, 9, -12],
      skyLow: [0.92, 0.56, 0.39],
      skyHigh: [0.24, 0.25, 0.44],
      cloudTint: [0.98, 0.74, 0.58],
    },
  }
  const moodOrder = ['dawn', 'day', 'sunset']
  let currentMood = 'dawn'

  const skyUniforms = {
    uSkyLow: { value: new THREE.Vector3(...LIGHTING_MOODS.dawn.skyLow) },
    uSkyHigh: { value: new THREE.Vector3(...LIGHTING_MOODS.dawn.skyHigh) },
    uCloudTint: { value: new THREE.Vector3(...LIGHTING_MOODS.dawn.cloudTint) },
    uTime: { value: 0 },
  }

  const cloudSky = new THREE.Mesh(new THREE.SphereGeometry(92, 32, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 skyDirection;
      void main() {
        skyDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 skyDirection;
      uniform vec3 uSkyLow;
      uniform vec3 uSkyHigh;
      uniform vec3 uCloudTint;
      uniform float uTime;
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float noise(vec2 p) {
        vec2 f = fract(p);
        vec2 i = floor(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x),
          mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
      }
      void main() {
        vec3 dir = normalize(skyDirection);
        vec3 sky = mix(uSkyLow, uSkyHigh, smoothstep(0., .72, dir.y));
        vec2 uv = dir.xz * 4.0 / max(.26, dir.y + .32) + vec2(uTime * 0.012, uTime * 0.005);
        float density = noise(uv) * .56 + noise(uv * 2.06) * .26
          + noise(uv * 4.14) * .12 + noise(uv * 8.29) * .06;
        float clouds = smoothstep(.44, .68, density) * smoothstep(-.01, .16, dir.y);
        vec3 cloudColor = mix(uSkyLow * 0.9, uCloudTint, smoothstep(.50, .74, density));
        gl_FragColor = vec4(mix(sky, cloudColor, clouds), 1.);
      }
    `,
  }))
  cloudSky.renderOrder = -1
  scene.add(cloudSky)

  function applyMood(moodKey) {
    const mood = LIGHTING_MOODS[moodKey] || LIGHTING_MOODS.dawn
    currentMood = moodKey
    scene.background.setHex(mood.fog)
    scene.fog.color.setHex(mood.fog)
    hemiLight.color.setHex(mood.hemiSky)
    hemiLight.groundColor.setHex(mood.hemiGround)
    hemiLight.intensity = mood.hemiInt
    sun.color.setHex(mood.sunColor)
    sun.intensity = mood.sunInt
    sun.position.set(...mood.sunPos)
    skyUniforms.uSkyLow.value.set(...mood.skyLow)
    skyUniforms.uSkyHigh.value.set(...mood.skyHigh)
    skyUniforms.uCloudTint.value.set(...mood.cloudTint)
    const moodBtn = content.querySelector('[data-mood]')
    if (moodBtn) moodBtn.textContent = mood.label
  }
  applyMood('dawn')

  // Gentle drifting frangipani petals for living atmosphere
  const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const petalCount = prefersReducedMotion ? 0 : (touchDevice ? 28 : 48)
  const petalGeo = new THREE.PlaneGeometry(0.14, 0.14)
  const petalMat = new THREE.MeshBasicMaterial({ color: 0xfff8e7, side: THREE.DoubleSide, transparent: true, opacity: 0.86 })
  const petals = []
  const petalGroup = new THREE.Group()
  for (let i = 0; i < petalCount; i++) {
    const mesh = new THREE.Mesh(petalGeo, petalMat)
    const state = {
      mesh,
      x: (Math.random() - 0.5) * 20,
      y: 0.5 + Math.random() * 8.5,
      z: (Math.random() - 0.5) * 24,
      speedY: 0.22 + Math.random() * 0.24,
      driftX: (Math.random() - 0.5) * 0.28,
      driftZ: (Math.random() - 0.5) * 0.22,
      phase: Math.random() * Math.PI * 2,
    }
    mesh.position.set(state.x, state.y, state.z)
    petalGroup.add(mesh)
    petals.push(state)
  }
  scene.add(petalGroup)

  // Interactive 3D Incense Offering (glowing sticks + rising smoke wisps)
  const incenseGroup = new THREE.Group()
  scene.add(incenseGroup)
  const smokeParticles = []
  const smokeGeo = new THREE.SphereGeometry(0.06, 8, 6)
  const stickGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.42, 6)
  const stickMat = new THREE.MeshStandardMaterial({ color: 0x7c3b20, roughness: 0.9 })
  const emberGeo = new THREE.SphereGeometry(0.018, 6, 6)
  const emberMat = new THREE.MeshBasicMaterial({ color: 0xff5a1f })
  const incenseBaseGeo = new THREE.CylinderGeometry(0.11, 0.14, 0.14, 12)
  const incenseBaseMat = new THREE.MeshStandardMaterial({ color: 0x8f6b3e, metalness: 0.4, roughness: 0.5 })
  const offeredPositions = new Set()
  let incenseTotalCount = 0
  const siteKey = model.kind === 'clan-plot' ? 'clan-plot' : 'original'

  function spawnIncenseAt(position, labelText, { silent = false } = {}) {
    const key = `${Math.round(position.x * 2)}:${Math.round(position.z * 2)}`
    if (!silent) incenseTotalCount += 1
    if (!offeredPositions.has(key)) {
      offeredPositions.add(key)
      const holder = new THREE.Group()
      holder.position.set(position.x, Math.max(0.08, position.y - 0.35), position.z + 0.48)
      const base = new THREE.Mesh(incenseBaseGeo, incenseBaseMat)
      base.position.y = 0.07
      holder.add(base)
      for (const tilt of [-0.12, 0, 0.12]) {
        const stick = new THREE.Mesh(stickGeo, stickMat)
        stick.position.set(tilt * 0.25, 0.3, 0)
        stick.rotation.z = tilt
        holder.add(stick)
        const ember = new THREE.Mesh(emberGeo, emberMat)
        ember.position.set(tilt * 0.48, 0.5, 0)
        holder.add(ember)
      }
      const glow = new THREE.PointLight(0xff8c42, 1.4, 3.2)
      glow.position.set(0, 0.55, 0.1)
      holder.add(glow)
      incenseGroup.add(holder)

      // Spawn soft rising smoke particles from this incense burner
      for (let i = 0; i < 10; i++) {
        const mat = new THREE.MeshBasicMaterial({ color: 0xf6f3ee, transparent: true, opacity: 0.32, depthWrite: false })
        const puff = new THREE.Mesh(smokeGeo, mat)
        const origin = new THREE.Vector3(holder.position.x, holder.position.y + 0.52, holder.position.z)
        puff.position.copy(origin)
        incenseGroup.add(puff)
        smokeParticles.push({
          mesh: puff,
          mat,
          origin,
          age: i * 0.35,
          life: 3.4,
          sway: Math.random() * Math.PI * 2,
        })
      }
    }
    if (!silent) {
      const toast = content.querySelector('#heritage-incense-toast')
      if (toast) {
        toast.hidden = false
        toast.textContent = `🕯️ Đã thắp nén hương tưởng niệm${labelText ? ` tại ${labelText}` : ''} (${incenseTotalCount} lượt dâng hương)`
      }
    }
  }

  function renderGuestbook(data) {
    incenseTotalCount = Number(data?.totalCount) || 0
    const countEl = content.querySelector('#guestbook-count')
    const listEl = content.querySelector('#guestbook-list')
    if (countEl) {
      countEl.textContent = incenseTotalCount
        ? `Tổng cộng ${incenseTotalCount} lượt thắp hương tưởng niệm từ con cháu.`
        : 'Hãy là người đầu tiên thắp nén hương tưởng niệm cho tổ tiên.'
    }
    if (!listEl) return
    listEl.replaceChildren()
    const tributes = Array.isArray(data?.tributes) ? data.tributes : []
    for (const t of tributes.slice(0, 12)) {
      const item = document.createElement('div')
      item.className = 'p-3 rounded border'
      item.style.background = 'var(--mh-surface-warm, #fcfaf6)'
      const top = document.createElement('div')
      top.className = 'fw-semibold'
      top.textContent = `🕯️ ${t.senderName || 'Con cháu trong họ'} đã thắp hương tại ${t.graveLabel || 'khu mộ'}`
      const time = document.createElement('div')
      time.className = 'small text-secondary'
      time.textContent = new Date(t.createdAt).toLocaleString('vi-VN')
      item.append(top)
      if (t.message) {
        const msg = document.createElement('div')
        msg.className = 'mt-1'
        msg.textContent = `“${t.message}”`
        item.append(msg)
      }
      item.append(time)
      listEl.append(item)
    }
  }

  async function persistIncense(graveId, graveLabel, position, senderName = '', message = '') {
    spawnIncenseAt(position, graveLabel)
    try {
      const res = await fetch('/api/heritage/incense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site: siteKey, graveId, graveLabel, senderName, message }),
      })
      if (res.ok) {
        const data = await res.json()
        renderGuestbook(data)
      }
    } catch {}
  }

  // Load persisted incense tributes on startup and light burners on recently visited graves
  fetch(`/api/heritage/incense?site=${encodeURIComponent(siteKey)}`)
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data) return
      renderGuestbook(data)
      for (const t of (data.tributes || []).slice(0, 8)) {
        const p = t.graveId ? plaques.find(({ userData }) => String(userData.graveId) === String(t.graveId)) : null
        if (p) spawnIncenseAt(p.position, t.graveLabel, { silent: true })
        else spawnIncenseAt(defaultIncensePos(), 'Lư hương tổng trước sân', { silent: true })
      }
    })
    .catch(() => {})

  const incenseForm = content.querySelector('#incense-form')
  incenseForm?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const senderInput = content.querySelector('#incense-sender')
    const msgInput = content.querySelector('#incense-message')
    const submitBtn = content.querySelector('#incense-submit')
    const selectedId = finder.value
    const plaque = selectedId ? plaques.find(({ userData }) => String(userData.graveId) === selectedId) : null
    const pos = plaque ? plaque.position : defaultIncensePos()
    const lbl = plaque ? labelGrave(plaque.userData.graveId) : 'Lư hương tổng trước sân'
    submitBtn.disabled = true
    await persistIncense(plaque?.userData.graveId ?? null, lbl, pos, senderInput?.value.trim() || '', msgInput?.value.trim() || '')
    if (msgInput) msgInput.value = ''
    submitBtn.disabled = false
  })
  const { obstacles, plaques, urnTargets, mainUrnPosition, altarUrnPosition, templeTiers, setTierLabel, extraDepth } = buildScene(scene, model, render)
  const isClanPlot = model.kind === 'clan-plot'
  const isTemple = model.kind === 'temple'
  const isStandardPlot = model.kind === 'standard-plot'
  const isGrandPlot = model.kind === 'grand-plot'
  const defaultIncensePos = () =>
    (isTemple && altarUrnPosition) ? altarUrnPosition : (mainUrnPosition || new THREE.Vector3(0, 0.55, isClanPlot ? -7.5 : -8.5))
  const slotLabel = model.slotLabel || (isTemple ? 'Bài vị' : 'Mộ số')
  const views = isTemple
    ? templeViews
    : isStandardPlot
      ? standardPlotViews
      : isGrandPlot
        ? grandPlotViews
        : isClanPlot
          ? clanPlotViews
          : graveyardViews
  const walker = createWalker(
    scene,
    obstacles,
    isTemple
      ? { start: [0, 0.02, 11.4], bounds: [-10.5, 10.5, -8.5, 14.5], getGroundY: getTempleGroundY }
      : isStandardPlot
        ? {
            start: [0, 0.02, 10.2],
            bounds: [-7.4, 7.4, -10.2 - extraDepth, 12.8],
            getGroundY: (x, z) => getStandardPlotGroundY(x, z, extraDepth),
          }
        : isGrandPlot
          ? {
              start: [0, 0.02, 13.0],
              bounds: [-11.4, 11.4, -13.5 - extraDepth, 16.0],
              getGroundY: (x, z) => getGrandPlotGroundY(x, z, extraDepth),
            }
          : isClanPlot
            ? { start: [-1.22, .02, 9.8], bounds: [-5.25, 5.25, -9, 13.85] }
            : undefined
  )

  const camera = new THREE.PerspectiveCamera(41, 1, .1, 125)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.cursorStyle = 'grab'
  controls.minDistance = 2
  controls.maxDistance = 72
  controls.maxPolarAngle = Math.PI / 2 - .07

  const buttons = [...content.querySelectorAll('[data-view]')]
  const walkButton = content.querySelector('[data-walk]')
  const walkPad = content.querySelector('.heritage-walk-pad')
  const help = content.querySelector('.heritage-help')
  const plaqueStatus = content.querySelector('.heritage-plaque')
  const keys = new Set()
  const touches = new Map()
  const turnKeys = {
    KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down',
    KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  }
  let isWalking = false
  let isAutoTour = false
  let autoTourIndex = 0
  let autoTourPauseUntil = 0
  let activeFly = null
  let lastFrame = 0
  let idleFrames = 0
  let pointerStart
  const pointer = new THREE.Vector2()
  const ray = new THREE.Raycaster()

  const TOUR_CAPTION_EL = content.querySelector('#heritage-tour-caption')
  const AUTO_TOUR_BTN = content.querySelector('[data-autotour]')
  const MOOD_BTN = content.querySelector('[data-mood]')
  const INCENSE_BTN = content.querySelector('[data-incense]')
  const INCENSE_ALL_BTN = content.querySelector('[data-incense-all]')
  const INCENSE_ALL_FORM_BTN = content.querySelector('#incense-all-btn')
  if (isTemple) {
    if (INCENSE_ALL_BTN) INCENSE_ALL_BTN.hidden = false
    if (INCENSE_ALL_FORM_BTN) INCENSE_ALL_FORM_BTN.hidden = false
  }

  const AUTO_TOUR_STOPS = [
    {
      view: 'overview',
      title: 'Toàn cảnh khu mộ gia tộc',
      text: 'Nhìn từ trên cao, toàn bộ khuôn viên được bố trí trang nghiêm, lối đi rộng rãi rợp bóng hoa sứ và hướng về bình phong tổ tiên.',
    },
    {
      view: 'gate',
      title: 'Cổng vào & đôi câu đối dòng họ',
      text: 'Cổng chính lưu giữ những câu đối nhắc nhở con cháu đạo lý uống nước nhớ nguồn, giữ gìn nề nếp gia phong qua nhiều thế hệ.',
    },
    {
      view: 'graves',
      title: 'Các dãy phần mộ tổ tiên',
      text: 'Con cháu có thể chạm trực tiếp vào bất kỳ bia mộ nào để xem tên tuổi, thắp nén hương tưởng niệm hoặc gửi ảnh kỷ niệm.',
    },
    {
      view: 'screen',
      title: 'Bình phong & bia tộc',
      text: 'Bình phong phía cuối khuôn viên là điểm hội tụ linh khí và ghi dấu lịch sử hình thành của cả dòng họ.',
    },
  ]

  function computeFramedPosition(name) {
    const view = views[name]
    const target = new THREE.Vector3(...view.target)
    const pos = new THREE.Vector3(...view.position)
    const width = container.clientWidth || 1
    const height = container.clientHeight || 1
    const offset = pos.clone().sub(target)
    const scale = Math.max(1, Math.min(3.1, 1.43 * height / width))
    pos.copy(target).addScaledVector(offset, scale)
    return { pos, target }
  }

  function startFlyTo(destPos, destTarget, duration = 1.25) {
    if (prefersReducedMotion || duration <= 0) {
      camera.position.copy(destPos)
      controls.target.copy(destTarget)
      controls.update()
      activeFly = null
      render()
      return
    }
    activeFly = {
      startPos: camera.position.clone(),
      startTarget: controls.target.clone(),
      endPos: destPos.clone(),
      endTarget: destTarget.clone(),
      elapsed: 0,
      duration,
    }
  }

  function stopAutoTour() {
    if (!isAutoTour) return
    isAutoTour = false
    if (AUTO_TOUR_BTN) {
      AUTO_TOUR_BTN.setAttribute('aria-pressed', 'false')
      AUTO_TOUR_BTN.textContent = '▶ Tham quan tự động'
    }
    if (TOUR_CAPTION_EL) TOUR_CAPTION_EL.hidden = true
  }

  function advanceAutoTour(nowMs) {
    const stop = AUTO_TOUR_STOPS[autoTourIndex % AUTO_TOUR_STOPS.length]
    const { pos, target } = computeFramedPosition(stop.view)
    markView(stop.view)
    startFlyTo(pos, target, 2.2)
    if (TOUR_CAPTION_EL) {
      TOUR_CAPTION_EL.hidden = false
      TOUR_CAPTION_EL.innerHTML = ''
      const titleEl = document.createElement('strong')
      titleEl.textContent = `${autoTourIndex % AUTO_TOUR_STOPS.length + 1}/${AUTO_TOUR_STOPS.length} · ${stop.title}`
      const textEl = document.createElement('p')
      textEl.textContent = stop.text
      TOUR_CAPTION_EL.append(titleEl, textEl)
    }
    autoTourPauseUntil = nowMs + 6800
    autoTourIndex += 1
  }

  function tickScene(now) {
    const dt = Math.min((now - (lastFrame || now)) / 1000, 0.05)
    lastFrame = now
    skyUniforms.uTime.value = now * 0.001

    if (isWalking) {
      const directions = new Set([...Array.from(keys, (key) => turnKeys[key]), ...touches.values()])
      const forward = Number(directions.has('up')) - Number(directions.has('down'))
      const side = Number(directions.has('right')) - Number(directions.has('left'))
      if (forward || side) {
        const [dx, dz, dy = 0] = walker.update(dt, forward, side, camera)
        camera.position.x += dx
        camera.position.y += dy
        camera.position.z += dz
        controls.target.x += dx
        controls.target.y += dy
        controls.target.z += dz
        controls.update()
      }
    }

    if (activeFly) {
      activeFly.elapsed += dt
      const t = Math.min(1, activeFly.elapsed / activeFly.duration)
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
      camera.position.lerpVectors(activeFly.startPos, activeFly.endPos, ease)
      controls.target.lerpVectors(activeFly.startTarget, activeFly.endTarget, ease)
      controls.update()
      if (t >= 1) activeFly = null
    } else if (isAutoTour && now >= autoTourPauseUntil) {
      advanceAutoTour(now)
    }

    // Animate drifting frangipani petals
    for (const p of petals) {
      p.y -= p.speedY * dt
      p.x += (p.driftX + Math.sin(now * 0.0012 + p.phase) * 0.18) * dt
      p.z += (p.driftZ + Math.cos(now * 0.001 + p.phase) * 0.14) * dt
      if (p.y < 0.05) {
        p.y = 7.5 + Math.random() * 2
        p.x = (Math.random() - 0.5) * 18
        p.z = (Math.random() - 0.5) * 22
      }
      p.mesh.position.set(p.x, p.y, p.z)
      p.mesh.rotation.x += dt * 0.9
      p.mesh.rotation.y += dt * 0.6
    }

    // Animate incense smoke wisps
    for (const s of smokeParticles) {
      s.age += dt
      if (s.age > s.life) s.age = 0
      const ratio = s.age / s.life
      s.mesh.position.set(
        s.origin.x + Math.sin(s.age * 1.8 + s.sway) * (0.06 + ratio * 0.14),
        s.origin.y + ratio * 1.25,
        s.origin.z + Math.cos(s.age * 1.4 + s.sway) * 0.06
      )
      const scale = 0.7 + ratio * 2.1
      s.mesh.scale.set(scale, scale, scale)
      s.mat.opacity = Math.sin(ratio * Math.PI) * 0.34
    }

    render()
  }

  function setWalking(value) {
    if (value) stopAutoTour()
    isWalking = value
    walker.person.visible = value
    walkButton.setAttribute('aria-pressed', String(value))
    walkPad.hidden = !value
    plaqueStatus.hidden = true
    help.textContent = value
      ? 'Dùng WASD, phím mũi tên hoặc nút trên màn hình để đi. Kéo để đổi hướng nhìn.'
      : 'Kéo để xoay góc nhìn • Chạm vào từng bia mộ để xem thông tin hoặc thắp hương tưởng niệm.'
    keys.clear()
    touches.clear()
    idleFrames = 0
    if (value) {
      activeFly = null
      markView(null)
      controls.maxDistance = 8
      walker.aim(camera, controls.target)
      controls.update()
    } else {
      controls.maxDistance = 72
    }
  }

  AUTO_TOUR_BTN?.addEventListener('click', () => {
    if (isAutoTour) {
      stopAutoTour()
      return
    }
    setWalking(false)
    showGrave(null)
    isAutoTour = true
    autoTourIndex = 0
    AUTO_TOUR_BTN.setAttribute('aria-pressed', 'true')
    AUTO_TOUR_BTN.textContent = '⏸ Dừng tham quan'
    advanceAutoTour(performance.now())
  })

  MOOD_BTN?.addEventListener('click', () => {
    const nextIdx = (moodOrder.indexOf(currentMood) + 1) % moodOrder.length
    applyMood(moodOrder[nextIdx])
    render()
  })

  async function lightIncenseForAll(senderName = '', message = '') {
    const label = isTemple ? 'Toàn bộ bài vị trên bàn thờ tổ' : 'Toàn bộ khu mộ tổ tiên'
    // Light main bronze altar burner + gentle embers across tablets
    const burnerPos = defaultIncensePos()
    spawnIncenseAt(burnerPos, label)
    const sampleStep = Math.max(1, Math.ceil(plaques.length / 12))
    for (let i = 0; i < plaques.length; i += sampleStep) {
      const p = plaques[i]
      if (p) spawnIncenseAt(p.position, label, { silent: true })
    }
    try {
      const res = await fetch('/api/heritage/incense', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ site: siteKey, graveId: null, graveLabel: label, senderName, message }),
      })
      if (res.ok) {
        const data = await res.json()
        renderGuestbook(data)
      }
    } catch {}
  }

  INCENSE_BTN?.addEventListener('click', () => {
    const selectedId = finder.value
    const plaque = selectedId ? plaques.find(({ userData }) => String(userData.graveId) === selectedId) : null
    const senderName = content.querySelector('#incense-sender')?.value.trim() || ''
    if (plaque) {
      persistIncense(plaque.userData.graveId, labelGrave(plaque.userData.graveId), plaque.position, senderName)
    } else if (isTemple) {
      lightIncenseForAll(senderName)
    } else {
      persistIncense(null, 'Lư hương tổng trước sân', defaultIncensePos(), senderName)
    }
  })

  INCENSE_ALL_BTN?.addEventListener('click', () => {
    const senderName = content.querySelector('#incense-sender')?.value.trim() || ''
    const msg = content.querySelector('#incense-message')?.value.trim() || ''
    if (isTemple) {
      stopAutoTour()
      setWalking(false)
      showGrave(null)
      markView('graves')
      const { pos, target } = computeFramedPosition('graves')
      startFlyTo(pos, target, 1.0)
    }
    lightIncenseForAll(senderName, msg)
  })

  INCENSE_ALL_FORM_BTN?.addEventListener('click', async () => {
    const senderInput = content.querySelector('#incense-sender')
    const msgInput = content.querySelector('#incense-message')
    INCENSE_ALL_FORM_BTN.disabled = true
    await lightIncenseForAll(senderInput?.value.trim() || '', msgInput?.value.trim() || '')
    if (msgInput) msgInput.value = ''
    INCENSE_ALL_FORM_BTN.disabled = false
  })

  renderer.setAnimationLoop(tickScene)

  walkButton.addEventListener('click', () => {
    setWalking(!isWalking)
    if (!isWalking) {
      markView('gate')
      resize()
    }
  })
  window.addEventListener('keydown', (event) => {
    if (!isWalking || !turnKeys[event.code] || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    keys.add(event.code)
  })
  window.addEventListener('keyup', (event) => keys.delete(event.code))
  window.addEventListener('blur', () => {
    keys.clear()
    touches.clear()
  })
  for (const button of walkPad.querySelectorAll('[data-move]')) {
    button.addEventListener('pointerdown', (event) => {
      button.setPointerCapture(event.pointerId)
      touches.set(event.pointerId, button.dataset.move)
    })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (event) => touches.delete(event.pointerId))
    }
  }
  renderer.domElement.addEventListener('pointerdown', (event) => {
    pointerStart = { id: event.pointerId, x: event.clientX, y: event.clientY }
  })
  renderer.domElement.addEventListener('pointerup', (event) => {
    if (pointerStart?.id !== event.pointerId || Math.hypot(event.clientX - pointerStart.x, event.clientY - pointerStart.y) > 5) return
    const bounds = renderer.domElement.getBoundingClientRect()
    pointer.set(2 * (event.clientX - bounds.left) / bounds.width - 1, 1 - 2 * (event.clientY - bounds.top) / bounds.height)
    ray.setFromCamera(pointer, camera)
    const visiblePlaques = plaques.filter((p) => p.visible && (!p.parent || p.parent.visible))
    const interactiveHits = ray.intersectObjects([...urnTargets, ...visiblePlaques], false)
    const hit = interactiveHits[0]
    if (hit && urnTargets.includes(hit.object)) {
      const senderName = content.querySelector('#incense-sender')?.value.trim() || ''
      if (isTemple && hit.object.userData?.isAltarUrn) {
        lightIncenseForAll(senderName)
      } else {
        persistIncense(null, 'Lư hương tổng trước sân', defaultIncensePos(), senderName)
      }
      return
    }
    const grave = hit && visiblePlaques.includes(hit.object) ? hit.object.userData.graveId : null
    showGrave(grave)
  })

  const finder = content.querySelector('#heritage-grave')

  function formatYears(member) {
    if (!member) return ''
    const b = (member.birthDateText || member.birthDate || '').slice(0, 4)
    const d = (member.deathDateText || member.deathDate || '').slice(0, 4)
    if (b && d) return `${b} – ${d}`
    if (b) return `SN ${b}`
    if (d) return `Mất ${d}`
    return ''
  }

  function paintPlaque(plaque, graveId, member) {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 384
    const ctx = canvas.getContext('2d')
    const templeStyle = Boolean(plaque.userData.isTempleTablet || isTemple)

    ctx.fillStyle = templeStyle ? '#5c1212' : '#151817'
    ctx.fillRect(0, 0, 256, 384)
    ctx.strokeStyle = templeStyle ? '#e5be5c' : '#c6b177'
    ctx.lineWidth = 8
    ctx.strokeRect(10, 10, 236, 364)
    ctx.lineWidth = 2
    ctx.strokeRect(20, 20, 216, 344)

    ctx.textAlign = 'center'
    ctx.fillStyle = templeStyle ? '#f7d87c' : '#e8dcba'
    ctx.font = 'bold 21px Georgia'
    const genPrefix = member?.generation && member.generation < 90 ? `ĐỜI ${member.generation} · ` : ''
    ctx.fillText(`${genPrefix}${slotLabel.toUpperCase()} ${String(graveId).padStart(2, '0')}`, 128, 56, 206)

    if (member?.name) {
      const words = member.name.trim().split(/\s+/)
      const lines = []
      let current = ''
      for (const word of words) {
        const next = current ? `${current} ${word}` : word
        if (next.length > 13 && current) {
          lines.push(current)
          current = word
        } else {
          current = next
        }
      }
      if (current) lines.push(current)

      ctx.fillStyle = '#fff5d6'
      ctx.font = 'bold 30px Georgia'
      const startY = 165 - ((lines.length - 1) * 38) / 2
      lines.slice(0, 4).forEach((line, idx) => {
        ctx.fillText(line, 128, startY + idx * 38, 204)
      })

      const years = formatYears(member)
      if (years) {
        ctx.fillStyle = templeStyle ? '#f3cf73' : '#c8be9d'
        ctx.font = '22px Georgia'
        ctx.fillText(years, 128, 326, 200)
      }
    } else {
      ctx.fillStyle = 'rgba(245, 226, 175, 0.45)'
      ctx.font = '20px Georgia'
      ctx.fillText('Chưa gắn tên', 128, 196, 190)
    }

    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const prevMat = plaque.material
    plaque.material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.48 })
    if (prevMat && prevMat.userData?.isDynamicPlaque) {
      prevMat.map?.dispose()
      prevMat.dispose()
    }
    plaque.material.userData = { isDynamicPlaque: true }
  }

  function showGrave(grave) {
    finder.value = grave ?? ''
    plaqueStatus.hidden = !grave
    if (!grave) return
    const numStr = String(grave).padStart(2, '0')
    const member = graveMembers?.links[grave]
    const years = formatYears(member)
    plaqueStatus.textContent = member
      ? `${slotLabel} ${numStr} · ${member.name}${years ? ` (${years})` : ''}`
      : `${slotLabel} ${numStr} · Chưa có thông tin`
    if (graveMembers?.canEdit) {
      const edit = document.createElement('button')
      edit.type = 'button'
      edit.textContent = member ? 'Đổi người được gắn' : 'Gắn thành viên'
      edit.addEventListener('click', () => graveMembers.open(grave))
      plaqueStatus.append(edit)
    }
    const incenseGraveBtn = document.createElement('button')
    incenseGraveBtn.type = 'button'
    incenseGraveBtn.className = 'heritage-plaque-incense'
    incenseGraveBtn.textContent = isTemple ? '🕯️ Thắp nén hương tại bài vị này' : '🕯️ Thắp nén hương tại mộ này'
    incenseGraveBtn.addEventListener('click', () => {
      const targetPlaque = plaques.find(({ userData }) => userData.graveId === grave)
      const senderName = content.querySelector('#incense-sender')?.value.trim() || ''
      if (targetPlaque) persistIncense(grave, labelGrave(grave), targetPlaque.position, senderName)
    })
    plaqueStatus.append(incenseGraveBtn)
    if (isClanPlot) {
      const contribute = document.createElement('a')
      contribute.href = plotContributionLink('grave-' + grave)
      contribute.textContent = 'Gửi tư liệu về mộ này'
      const share = document.createElement('button')
      share.type = 'button'
      share.dataset.shareGrave = grave
      share.textContent = 'Chia sẻ mộ này'
      const propose = document.createElement('a')
      propose.href = plotContributionLink('grave-' + grave, 'grave-member')
      propose.textContent = 'Đề xuất gắn thành viên'
      plaqueStatus.append(propose, contribute, share)
    }
  }

  // Temple Generation-Group Pagination (works seamlessly from 3 generations up to 15+ generations / 1000 members)
  let templePages = []
  let activeTemplePage = 0
  const graveToTemplePage = new Map()
  const templeGenBar = content.querySelector('#temple-gen-bar')
  const templeGenTabs = content.querySelector('#temple-gen-tabs')

  function buildTemplePages(links) {
    const pages = []
    graveToTemplePage.clear()
    if (!templeTiers?.length || !links) return pages

    const assigned = Object.entries(links)
      .map(([grave, member]) => ({ graveId: Number(grave), member }))
      .filter((x) => x.member)

    if (assigned.length === 0) return pages

    const byGen = new Map()
    for (const item of assigned) {
      const g = item.member.generation && item.member.generation < 90 ? Number(item.member.generation) : 99
      if (!byGen.has(g)) byGen.set(g, [])
      byGen.get(g).push(item)
    }
    const sortedGens = [...byGen.keys()].sort((a, b) => a - b)

    // Build rows: each generation gets its own tier(s); if a generation exceeds tier capacity, chunk cleanly
    const tierCount = templeTiers.length
    const queue = sortedGens.map((g) => ({
      gen: g,
      items: byGen.get(g).sort((a, b) => a.graveId - b.graveId),
      offset: 0,
      part: 0,
      totalParts: 0,
    }))

    while (queue.length > 0) {
      const pageRows = []
      const pageGens = new Set()

      for (let t = 0; t < tierCount && queue.length > 0; t++) {
        const cap = templeTiers[t].capacity
        const cur = queue[0]
        const remaining = cur.items.length - cur.offset
        const take = Math.min(cap, remaining)
        const slice = cur.items.slice(cur.offset, cur.offset + take)
        const needsSplit = cur.offset > 0 || remaining > cap
        cur.part += 1
        cur.offset += take

        const baseLabel = cur.gen < 90 ? `ĐỜI ${cur.gen}` : 'CÁC VỊ KHÁC'
        const label = needsSplit ? `${baseLabel} (${cur.part})` : baseLabel
        pageRows.push({ tierIndex: t, gen: cur.gen, label, items: slice })
        pageGens.add(cur.gen)

        if (cur.offset >= cur.items.length) {
          queue.shift()
        }
      }

      const gensArr = [...pageGens].filter((g) => g < 90).sort((a, b) => a - b)
      let tabLabel
      if (gensArr.length === 0) tabLabel = 'Các vị khác'
      else if (gensArr.length === 1) tabLabel = `Đời ${gensArr[0]}`
      else tabLabel = `Đời ${gensArr[0]} – ${gensArr[gensArr.length - 1]}`

      const pageIndex = pages.length
      // Ensure unique tab label if a single huge generation spans multiple pages
      const sameCount = pages.filter((p) => p.baseTabLabel === tabLabel).length
      const displayTab = sameCount > 0 ? `${tabLabel} (${sameCount + 1})` : tabLabel

      for (const row of pageRows) {
        for (const item of row.items) {
          graveToTemplePage.set(String(item.graveId), pageIndex)
        }
      }
      pages.push({ baseTabLabel: tabLabel, tabLabel: displayTab, rows: pageRows })
    }

    return pages
  }

  function renderTempleGenTabs() {
    if (!templeGenBar || !templeGenTabs) return
    if (!isTemple || templePages.length <= 1) {
      templeGenBar.hidden = true
      return
    }
    templeGenBar.hidden = false
    templeGenTabs.replaceChildren()
    templePages.forEach((page, idx) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `btn btn-sm ${idx === activeTemplePage ? 'btn-primary' : 'btn-outline-secondary'}`
      btn.textContent = page.tabLabel
      btn.setAttribute('aria-pressed', String(idx === activeTemplePage))
      btn.addEventListener('click', () => {
        applyTemplePage(idx)
        render()
      })
      templeGenTabs.append(btn)
    })
  }

  function applyTemplePage(pageIndex) {
    if (!isTemple || !templeTiers?.length || templePages.length === 0) return
    activeTemplePage = Math.max(0, Math.min(pageIndex, templePages.length - 1))
    const page = templePages[activeTemplePage]

    for (let t = 0; t < templeTiers.length; t++) {
      const tier = templeTiers[t]
      const row = page.rows.find((r) => r.tierIndex === t)
      setTierLabel?.(t, row ? row.label : '')

      for (let i = 0; i < tier.slots.length; i++) {
        const slot = tier.slots[i]
        const item = row?.items[i]
        if (item) {
          slot.root.visible = true
          slot.plaque.userData.graveId = item.graveId
          slot.plaque.userData.generationLabel = row.label
          paintPlaque(slot.plaque, item.graveId, item.member)
        } else {
          slot.root.visible = false
          slot.plaque.userData.graveId = null
        }
      }
    }
    renderTempleGenTabs()
  }

  function syncTempleFinderAll() {
    if (!isTemple || !graveMembers?.links) return
    const prev = finder.value
    while (finder.options.length > 1) finder.remove(1)
    const entries = Object.entries(graveMembers.links)
      .map(([g, m]) => ({ graveId: Number(g), member: m }))
      .filter((x) => x.member)
      .sort((a, b) => (a.member.generation ?? 99) - (b.member.generation ?? 99) || a.graveId - b.graveId)
    for (const { graveId } of entries) {
      finder.add(new Option(labelGrave(graveId), graveId))
    }
    if (prev && [...finder.options].some((o) => o.value === prev)) finder.value = prev
  }

  function focusGrave(value) {
    if (isTemple && templePages.length > 0 && graveToTemplePage.has(String(value))) {
      const targetPage = graveToTemplePage.get(String(value))
      if (targetPage !== activeTemplePage) {
        applyTemplePage(targetPage)
      }
    }
    const plaque = plaques.find(
      ({ userData, parent }) => String(userData.graveId) === String(value) && (!parent || parent.visible)
    )
    if (!plaque) {
      showGrave(null)
      return
    }
    stopAutoTour()
    setWalking(false)
    markView(null)
    const offset = Math.max(1, 1 / camera.aspect)
    const flyVec = isTemple ? new THREE.Vector3(0, 0.35, 2.3) : new THREE.Vector3(1.2, 1.6, 3.2)
    const destPos = plaque.position.clone().add(flyVec.multiplyScalar(offset))
    startFlyTo(destPos, plaque.position, 1.1)
    showGrave(plaque.userData.graveId)
  }

  function labelGrave(grave) {
    const number = `${slotLabel} ${String(grave).padStart(2, '0')}`
    const member = graveMembers?.links[grave]
    const genTag = member?.generation && member.generation < 90 ? `Đời ${member.generation} · ` : ''
    return member ? `${genTag}${number} · ${member.name}` : number
  }

  for (const plaque of plaques) {
    const { graveId } = plaque.userData
    paintPlaque(plaque, graveId, graveMembers?.links[graveId])
    finder.add(new Option(labelGrave(graveId), graveId))
  }

  let templeSyncQueued = false
  function scheduleTempleSync() {
    if (templeSyncQueued) return
    templeSyncQueued = true
    queueMicrotask(() => {
      templeSyncQueued = false
      if (!isTemple || !templeTiers?.length) return
      templePages = buildTemplePages(graveMembers?.links)
      if (templePages.length > 0) {
        applyTemplePage(Math.min(activeTemplePage, templePages.length - 1))
        syncTempleFinderAll()
        render()
      }
    })
  }

  if (isTemple && templeTiers?.length && graveMembers?.onRoster) {
    graveMembers.onRoster(() => scheduleTempleSync())
  }

  graveMembers?.onChange((grave) => {
    if (isTemple && templeTiers?.length) {
      scheduleTempleSync()
      return
    }
    const plaque = plaques.find(({ userData }) => userData.graveId === grave)
    if (plaque) paintPlaque(plaque, grave, graveMembers.links[grave])
    const option = [...finder.options].find(({ value }) => value === String(grave))
    if (option) option.textContent = labelGrave(grave)
    if (finder.value === String(grave)) showGrave(grave)
    render()
  })
  finder.hidden = false
  finder.addEventListener('change', () => focusGrave(finder.value))

  let selectedView = 'overview'
  function frameView(name, width, height) {
    const view = views[name]
    controls.target.fromArray(view.target)
    camera.position.fromArray(view.position)
    const offset = camera.position.clone().sub(controls.target)
    const scale = Math.max(1, Math.min(3.1, 1.43 * height / width))
    camera.position.copy(controls.target).addScaledVector(offset, scale)
    controls.update()
  }

  function render() {
    renderer.render(scene, camera)
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = container
    if (!width || !height) return
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setSize(width, height, false)
    if (selectedView) frameView(selectedView, width, height)
    render()
  }

  function markView(name) {
    selectedView = name
    buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.view === name)))
  }

  for (const button of buttons) {
    button.addEventListener('click', () => {
      stopAutoTour()
      setWalking(false)
      showGrave(null)
      markView(button.dataset.view)
      const { pos, target } = computeFramedPosition(button.dataset.view)
      startFlyTo(pos, target, 1.15)
    })
  }
  for (const button of content.querySelectorAll('[data-zoom]')) {
    button.addEventListener('click', () => {
      stopAutoTour()
      activeFly = null
      markView(null)
      if (button.dataset.zoom === 'in') controls.dollyIn(1 / 1.22)
      else controls.dollyOut(1 / 1.22)
      controls.update()
    })
  }
  controls.addEventListener('start', () => {
    stopAutoTour()
    activeFly = null
    markView(null)
  })
  controls.addEventListener('change', render)
  markView(isTemple ? 'overview' : 'gate')
  resize()
  if (initialGrave) focusGrave(initialGrave)
  new ResizeObserver(resize).observe(container)
  return { focusGrave }
}
