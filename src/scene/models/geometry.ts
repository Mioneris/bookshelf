import { BufferAttribute, BufferGeometry, type InterleavedBufferAttribute, Matrix4 } from 'three';

/**
 * Квантованные (нормализованные int16) и «перемежающиеся» атрибуты GLB → обычные float32.
 * Нужно для слияния и BatchedMesh (одинаковые типы атрибутов). Преобразование узла (сдвиг и масштаб
 * распаковки) НЕ обнуляется, а вшивается в положение: геометрия остаётся в тех же единицах сцены.
 */
export function toFloatGeometry(src: BufferGeometry, nodeMatrix?: Matrix4): BufferGeometry {
  const g = new BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'tangent'] as const) {
    const a = src.getAttribute(name) as BufferAttribute | InterleavedBufferAttribute | undefined;
    if (!a) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) {
      out[i * a.itemSize] = a.getX(i);
      if (a.itemSize > 1) out[i * a.itemSize + 1] = a.getY(i);
      if (a.itemSize > 2) out[i * a.itemSize + 2] = a.getZ(i);
      if (a.itemSize > 3) out[i * a.itemSize + 3] = a.getW(i);
    }
    g.setAttribute(name, new BufferAttribute(out, a.itemSize));
  }
  const idx = src.getIndex();
  if (idx) {
    const arr = idx.array;
    g.setIndex(new BufferAttribute(arr instanceof Uint32Array ? new Uint32Array(arr) : new Uint16Array(arr), 1));
  }
  if (nodeMatrix) g.applyMatrix4(nodeMatrix); // позиции и нормали; касательные — только поворот/равномерный масштаб
  return g;
}
