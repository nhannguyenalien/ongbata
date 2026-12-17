import * as THREE from 'three'

export function createWalker(scene, obstacles, {
  start = [-1.17, .02, 13.7],
  bounds = [-11.8, 11.8, -12, 19],
  getGroundY = null,
} = {}) {
  const [leftEdge, rightEdge, backEdge, frontEdge] = bounds
  const person = new THREE.Group()
  scene.add(person)
  const shirt = new THREE.MeshStandardMaterial({ color: 0xe4d5b6, roughness: .9 })
  const trousers = new THREE.MeshStandardMaterial({ color: 0x333f40 })
  const skin = new THREE.MeshStandardMaterial({ color: 0xb9815c })
  const hair = new THREE.MeshStandardMaterial({ color: 0x291f1b })
  const shoe = new THREE.MeshStandardMaterial({ color: 0x31281e })
  const oval = new THREE.SphereGeometry(1, 18, 12)

  function part(parent, material, x, y, z, w, h, d) {
    const mesh = new THREE.Mesh(oval, material)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    mesh.castShadow = true
    parent.add(mesh)
  }

  part(person, shirt, 0, 1.22, 0, .235, .30, .132)
  part(person, trousers, 0, .91, 0, .19, .15, .122)
  part(person, skin, 0, 1.51, 0, .063, .11, .062)
  part(person, skin, 0, 1.65, .012, .115, .15, .106)
  part(person, hair, 0, 1.725, -.012, .12, .091, .112)
  const limbs = [-1, 1].map((side) => {
    const leg = new THREE.Group()
    leg.position.set(side * .10, .89, 0)
    person.add(leg)
    part(leg, trousers, 0, -.41, 0, .082, .415, .079)
    part(leg, shoe, 0, -.80, .058, .087, .061, .149)
    const arm = new THREE.Group()
    arm.position.set(side * .22, 1.40, 0)
    arm.rotation.z = side * .14
    person.add(arm)
    part(arm, shirt, 0, -.17, 0, .068, .21, .071)
    part(arm, skin, 0, -.34, .01, .052, .125, .052)
    return { leg, arm }
  })
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(.27, 24), new THREE.MeshBasicMaterial({
    color: 0x191713, transparent: true, opacity: .24, depthWrite: false,
  }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -.014
  shadow.scale.y = .72
  person.add(shadow)
  person.position.fromArray(start)
  person.rotation.y = Math.PI
  person.visible = false
  let stride = 0
  const direction = new THREE.Vector3()
  const right = new THREE.Vector3()
  const focus = new THREE.Vector3()

  function blocked(x, z) {
    return x < leftEdge || x > rightEdge || z < backEdge || z > frontEdge ||
      obstacles.some(([left, right, front, back]) => x > left - .19 && x < right + .19 && z > front - .19 && z < back + .19)
  }

  function update(dt, forward, sideways, camera) {
    camera.getWorldDirection(direction)
    direction.y = 0
    direction.normalize()
    right.set(-direction.z, 0, direction.x)
    direction.multiplyScalar(forward).addScaledVector(right, sideways)
    const moving = direction.lengthSq() > 0
    direction.normalize()
    const x = person.position.x + direction.x * dt * 2.35
    const z = person.position.z + direction.z * dt * 2.35
    if (moving) person.rotation.y = Math.atan2(direction.x, direction.z)
    const oldX = person.position.x
    const oldY = person.position.y
    const oldZ = person.position.z
    if (!blocked(x, oldZ)) person.position.x = x
    if (!blocked(person.position.x, z)) person.position.z = z
    if (getGroundY) {
      const targetY = getGroundY(person.position.x, person.position.z)
      person.position.y = THREE.MathUtils.lerp(person.position.y, targetY, Math.min(1, dt * 16))
    }
    const dx = person.position.x - oldX
    const dy = person.position.y - oldY
    const dz = person.position.z - oldZ
    stride += Math.hypot(dx, dz) * 5.5
    const swing = dx || dz ? Math.sin(stride) * .58 : 0
    limbs.forEach(({ leg, arm }, index) => {
      const angle = index ? swing : -swing
      leg.rotation.x = THREE.MathUtils.lerp(leg.rotation.x, angle, .28)
      arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, -angle * .65, .28)
    })
    return [dx, dz, dy]
  }

  function aim(camera, target) {
    focus.copy(person.position).add(new THREE.Vector3(0, 1.16, 0))
    target.copy(focus)
    camera.position.copy(focus).add(new THREE.Vector3(0, 1.20, 3.34))
  }

  return { person, update, aim }
}
