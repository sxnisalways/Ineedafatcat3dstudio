import * as THREE from 'three';

function createGroundedMat(color: number, roughness = 0.72, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export interface DemoCharacterRig {
  group: THREE.Group;
  clips: THREE.AnimationClip[];
  name: string;
}

/**
 * Built-in procedural Demo Host (stylized street-haori character, ~1.72m tall, feet grounded at Y=0).
 * No environment/room meshes included — character only.
 */
export function createDemoHost(): DemoCharacterRig {
  const root = new THREE.Group();
  root.name = 'Demo_Host_Rig';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'Host_BodyPivot';
  root.add(bodyPivot);

  const skinMat = createGroundedMat(0xf5cfa8, 0.75);
  const haoriMat = createGroundedMat(0x1e293b, 0.65);
  const trimMat = createGroundedMat(0xf59e0b, 0.55);
  const shirtMat = createGroundedMat(0xf8fafc, 0.8);
  const pantsMat = createGroundedMat(0x0f172a, 0.85);
  const shoeMat = createGroundedMat(0x334155, 0.7);
  const hairMat = createGroundedMat(0x111827, 0.55);
  const eyeMat = createGroundedMat(0x0a0a0f, 0.2);
  const cyanAccentMat = createGroundedMat(0x22d3ee, 0.45);

  // Shoes (bottom strictly at Y = 0)
  const leftShoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.24), shoeMat);
  leftShoe.position.set(-0.12, 0.045, 0.03);
  leftShoe.name = 'Host_LeftShoe';
  const rightShoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.24), shoeMat);
  rightShoe.position.set(0.12, 0.045, 0.03);
  rightShoe.name = 'Host_RightShoe';
  root.add(leftShoe, rightShoe);

  // Legs
  const leftLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.66, 16), pantsMat);
  leftLeg.position.set(-0.12, 0.42, 0);
  const rightLeg = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.66, 16), pantsMat);
  rightLeg.position.set(0.12, 0.42, 0);
  root.add(leftLeg, rightLeg);

  // Inner shirt torso
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.58, 20), shirtMat);
  torso.position.set(0, 1.02, 0);
  bodyPivot.add(torso);

  // Street Haori coat wrapping torso
  const haoriBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.27, 0.64, 20, 1, false, 0.45, Math.PI * 2 - 0.9),
    haoriMat
  );
  haoriBody.position.set(0, 1.01, -0.01);
  haoriBody.rotation.y = Math.PI;
  bodyPivot.add(haoriBody);

  // Haori Cat-Orange trim collar stripes
  const leftTrim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.64, 0.04), trimMat);
  leftTrim.position.set(-0.11, 1.01, 0.2);
  leftTrim.rotation.z = -0.05;
  const rightTrim = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.64, 0.04), trimMat);
  rightTrim.position.set(0.11, 1.01, 0.2);
  rightTrim.rotation.z = 0.05;
  bodyPivot.add(leftTrim, rightTrim);

  // Waist badge accent
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.024, 10, 24), cyanAccentMat);
  belt.rotation.x = Math.PI / 2;
  belt.position.set(0, 0.77, 0);
  bodyPivot.add(belt);

  // Arms with wide Haori sleeves
  const leftArmPivot = new THREE.Group();
  leftArmPivot.name = 'Host_LeftArm';
  leftArmPivot.position.set(-0.27, 1.24, 0);
  const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.115, 0.34, 16), haoriMat);
  leftSleeve.position.set(-0.04, -0.15, 0);
  leftSleeve.rotation.z = -0.18;
  const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), skinMat);
  leftHand.position.set(-0.09, -0.35, 0.02);
  leftArmPivot.add(leftSleeve, leftHand);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.name = 'Host_RightArm';
  rightArmPivot.position.set(0.27, 1.24, 0);
  const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.115, 0.34, 16), haoriMat);
  rightSleeve.position.set(0.04, -0.15, 0);
  rightSleeve.rotation.z = 0.18;
  const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), skinMat);
  rightHand.position.set(0.09, -0.35, 0.02);
  rightArmPivot.add(rightSleeve, rightHand);
  bodyPivot.add(leftArmPivot, rightArmPivot);

  // Neck & Head
  const headPivot = new THREE.Group();
  headPivot.name = 'Host_Head';
  headPivot.position.set(0, 1.33, 0);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 14), skinMat);
  neck.position.set(0, 0.03, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 20), skinMat);
  head.position.set(0, 0.21, 0);
  head.scale.set(0.96, 1.04, 0.94);

  // Stylized Hair Cap & Bangs
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.205, 22, 16, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hairTop.position.set(0, 0.22, -0.01);
  const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.22, 0.16), hairMat);
  hairBack.position.set(0, 0.16, -0.12);
  const hairSpike = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.18, 10), hairMat);
  hairSpike.position.set(-0.07, 0.41, 0.04);
  hairSpike.rotation.z = 0.35;
  const hairStreak = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.14, 8), trimMat);
  hairStreak.position.set(0.09, 0.38, 0.08);
  hairStreak.rotation.z = -0.35;

  // Eyes & smile
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), eyeMat);
  leftEye.position.set(-0.068, 0.205, 0.172);
  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 10), eyeMat);
  rightEye.position.set(0.068, 0.205, 0.172);
  const smile = new THREE.Mesh(
    new THREE.TorusGeometry(0.036, 0.008, 8, 16, Math.PI),
    eyeMat
  );
  smile.position.set(0, 0.145, 0.172);
  smile.rotation.z = Math.PI;

  headPivot.add(neck, head, hairTop, hairBack, hairSpike, hairStreak, leftEye, rightEye, smile);
  bodyPivot.add(headPivot);

  // Subtle idle breathing & wave animation
  const times = [0, 0.6, 1.2, 1.8, 2.4];
  const bodyPosTrack = new THREE.VectorKeyframeTrack(
    'Host_BodyPivot.position',
    times,
    [0, 0, 0, 0, 0.018, 0, 0, 0, 0, 0, 0.018, 0, 0, 0, 0]
  );
  const rightArmRotTrack = new THREE.QuaternionKeyframeTrack(
    'Host_RightArm.quaternion',
    times,
    [
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.08)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.22)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.08)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.22)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.08)).toArray(),
    ]
  );
  const headRotTrack = new THREE.QuaternionKeyframeTrack(
    'Host_Head.quaternion',
    times,
    [
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0.04, 0.08, 0)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.02, -0.07, 0)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0)).toArray(),
    ]
  );

  const idleClip = new THREE.AnimationClip('Idle_Host', 2.4, [
    bodyPosTrack,
    rightArmRotTrack,
    headRotTrack,
  ]);

  return { group: root, clips: [idleClip], name: 'Host ตัวอย่าง (Street Haori)' };
}

/**
 * Built-in procedural Demo Fat Orange Cat (~0.78m tall, plump silhouette, paws grounded at Y=0).
 */
export function createDemoFatCat(): DemoCharacterRig {
  const root = new THREE.Group();
  root.name = 'Demo_FatCat_Rig';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'Cat_BodyPivot';
  root.add(bodyPivot);

  const orangeMat = createGroundedMat(0xf59e0b, 0.7);
  const stripeMat = createGroundedMat(0xb45309, 0.72);
  const creamMat = createGroundedMat(0xfef3c7, 0.8);
  const darkMat = createGroundedMat(0x0a0a0f, 0.25);
  const pinkMat = createGroundedMat(0xf472b6, 0.65);

  // Chubby paws (grounded at Y = 0)
  const pawPositions: Array<[number, number, number]> = [
    [-0.14, 0.055, 0.14],
    [0.14, 0.055, 0.14],
    [-0.16, 0.055, -0.11],
    [0.16, 0.055, -0.11],
  ];
  for (const [x, y, z] of pawPositions) {
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), creamMat);
    paw.scale.set(1.0, 0.65, 1.25);
    paw.position.set(x, y, z);
    root.add(paw);
  }

  // Round Fat Body
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.32, 26, 22), orangeMat);
  belly.scale.set(1.06, 0.92, 0.98);
  belly.position.set(0, 0.32, 0);
  bodyPivot.add(belly);

  // Cream chest/belly patch
  const bellyPatch = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), creamMat);
  bellyPatch.scale.set(0.95, 0.95, 0.55);
  bellyPatch.position.set(0, 0.29, 0.22);
  bodyPivot.add(bellyPatch);

  // Tabby stripes on back
  for (const zOff of [-0.05, -0.14, -0.22]) {
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.024, 8, 22, Math.PI * 0.65), stripeMat);
    stripe.position.set(0, 0.36, zOff);
    stripe.rotation.y = Math.PI / 2;
    stripe.rotation.z = Math.PI * 0.18;
    bodyPivot.add(stripe);
  }

  // Head
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 20), orangeMat);
  head.scale.set(1.12, 0.95, 0.96);
  head.position.set(0, 0.62, 0.08);
  bodyPivot.add(head);

  // Ears
  const leftEar = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 4), orangeMat);
  leftEar.position.set(-0.16, 0.82, 0.07);
  leftEar.rotation.set(0.08, Math.PI / 4, 0.32);
  const rightEar = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.16, 4), orangeMat);
  rightEar.position.set(0.16, 0.82, 0.07);
  rightEar.rotation.set(0.08, Math.PI / 4, -0.32);
  const leftInnerEar = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.095, 4), pinkMat);
  leftInnerEar.position.set(-0.155, 0.805, 0.11);
  leftInnerEar.rotation.set(0.1, Math.PI / 4, 0.32);
  const rightInnerEar = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.095, 4), pinkMat);
  rightInnerEar.position.set(0.155, 0.805, 0.11);
  rightInnerEar.rotation.set(0.1, Math.PI / 4, -0.32);
  bodyPivot.add(leftEar, rightEar, leftInnerEar, rightInnerEar);

  // Eyes, muzzle, nose
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.105, 16, 12), creamMat);
  muzzle.scale.set(1.25, 0.72, 0.65);
  muzzle.position.set(0, 0.565, 0.255);
  const leftEye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), darkMat);
  leftEye.position.set(-0.092, 0.64, 0.28);
  const rightEye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 12, 10), darkMat);
  rightEye.position.set(0.092, 0.64, 0.28);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10), pinkMat);
  nose.scale.set(1.2, 0.85, 0.7);
  nose.position.set(0, 0.59, 0.325);
  bodyPivot.add(muzzle, leftEye, rightEye, nose);

  // Wagging Tail Pivot
  const tailPivot = new THREE.Group();
  tailPivot.name = 'Cat_TailPivot';
  tailPivot.position.set(0, 0.24, -0.28);
  const tailMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.062, 0.36, 12), orangeMat);
  tailMesh.position.set(0, 0.15, -0.09);
  tailMesh.rotation.x = -0.6;
  const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), creamMat);
  tailTip.position.set(0, 0.3, -0.19);
  tailPivot.add(tailMesh, tailTip);
  bodyPivot.add(tailPivot);

  const times = [0, 0.5, 1.0, 1.5, 2.0];
  const bounceTrack = new THREE.VectorKeyframeTrack(
    'Cat_BodyPivot.scale',
    times,
    [1, 1, 1, 1.03, 0.96, 1.03, 1, 1, 1, 0.98, 1.04, 0.98, 1, 1, 1]
  );
  const tailTrack = new THREE.QuaternionKeyframeTrack(
    'Cat_TailPivot.quaternion',
    times,
    [
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.28)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.28)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.28)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.28)).toArray(),
      ...new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.28)).toArray(),
    ]
  );

  const idleClip = new THREE.AnimationClip('Idle_FatCat', 2.0, [bounceTrack, tailTrack]);

  return { group: root, clips: [idleClip], name: 'Fat Orange Cat ตัวอย่าง' };
}
