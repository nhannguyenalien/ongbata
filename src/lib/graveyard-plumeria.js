import * as THREE from 'three'

export function addCourtyardPlumerias(scene, obstacles) {
  const bark = new THREE.MeshStandardMaterial({ color: 0x85796a, roughness: .94 })
  const soil = new THREE.MeshStandardMaterial({ color: 0x544a36, roughness: 1 })
  const border = new THREE.MeshStandardMaterial({ color: 0x905a3d, roughness: 1 })
  const foliage = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .66 })
  const leaf = new THREE.PlaneGeometry(1, 1, 8, 2)
  const points = leaf.attributes.position
  for (let i = 0; i < points.count; i++) {
    const length = points.getX(i) + .5
    const width = points.getY(i)
    points.setXYZ(i, length, width * Math.sin(Math.PI * length) ** .75, .17 * Math.sin(Math.PI * length) * (1 - Math.abs(width)))
  }
  leaf.computeVertexNormals()
  const sprigs = new THREE.InstancedMesh(leaf, foliage, 2 * 5 * 3 * 9)
  const pose = new THREE.Object3D()
  const leafColor = new THREE.Color()
  const up = new THREE.Vector3(0, 1, 0)
  let leafIndex = 0

  function mesh(geometry, material, position) {
    const object = new THREE.Mesh(geometry, material)
    object.position.copy(position)
    object.castShadow = object.receiveShadow = true
    scene.add(object)
    return object
  }

  function limb(from, to, base, tip) {
    const direction = to.clone().sub(from)
    const object = mesh(new THREE.CylinderGeometry(tip, base, direction.length() + .025, 9), bark, from.clone().lerp(to, .5))
    object.quaternion.setFromUnitVectors(up, direction.normalize())
  }

  for (const [x, z, scale, heading] of [[-5.55, 15.1, 1.03, .42], [6.3, 15.65, .94, 1.16]]) {
    const base = new THREE.Vector3(x, .08, z)
    mesh(new THREE.BoxGeometry(1.56, .15, 1.42), border, new THREE.Vector3(x, .04, z))
    mesh(new THREE.BoxGeometry(1.34, .03, 1.20), soil, new THREE.Vector3(x, .12, z))
    obstacles.push([x - .78, x + .78, z - .71, z + .71])
    const fork = base.clone().add(new THREE.Vector3(-.19 * scale, 1.45 * scale, .16))
    limb(base, fork, .23 * scale, .17 * scale)
    for (let branch = 0; branch < 5; branch++) {
      const angle = heading + branch * Math.PI * 2 / 5
      const reach = (1.20 + .24 * Math.sin(branch * 3 + heading)) * scale
      const bend = fork.clone().add(new THREE.Vector3(Math.cos(angle) * reach, (1.09 + .25 * Math.sin(angle)) * scale, Math.sin(angle) * reach))
      limb(fork, bend, .109 * scale, .067 * scale)
      for (let twig = 0; twig < 3; twig++) {
        const turn = angle + (twig - 1) * .88
        const tip = bend.clone().add(new THREE.Vector3(.57 * scale * Math.cos(turn), (.70 + .21 * Math.sin(turn * 3)) * scale, .57 * scale * Math.sin(turn)))
        limb(bend, tip, .044 * scale, .017 * scale)
        for (let n = 0; n < 9; n++) {
          const azimuth = turn + n * 2.4
          pose.position.copy(tip)
          pose.position.y -= .17 * (n % 3)
          pose.rotation.set(-Math.PI / 2, 0, azimuth, 'YXZ')
          pose.rotateY(.10 + .44 * Math.sin(n * 3 + turn))
          pose.scale.set((.46 + .21 * Math.abs(Math.sin(azimuth * 2))) * scale, .19 * scale, .36 * scale)
          pose.updateMatrix()
          sprigs.setMatrixAt(leafIndex, pose.matrix)
          leafColor.setHSL(.22 + .055 * Math.sin(azimuth), .43 + .12 * Math.cos(azimuth), .24 + .08 * Math.sin(n + turn))
          sprigs.setColorAt(leafIndex++, leafColor)
        }
      }
    }
  }
  sprigs.castShadow = sprigs.receiveShadow = true
  scene.add(sprigs)
}
