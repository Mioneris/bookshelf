import {
  type BufferGeometry,
  Group,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type Texture,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { modelUrl } from '../../data/assets';
import { style } from '../../data/style';
import { toFloatGeometry } from './geometry';

export interface CatalogEntry {
  tris: number;
  kind?: string;
  thickness_u?: number;
  height_u?: number;
  depth_u?: number;
  collider_u?: [number, number, number];
  w_u?: number;
  h_u?: number;
  thick_u?: number;
  bulb_from_pivot_u?: number;
  shade_bottom_r_u?: number;
  /** детали стеллажа: габарит и границы в u (R-16) */
  size_u?: [number, number, number];
  bounds_u?: { min: [number, number, number]; max: [number, number, number] };
}

/** Одна часть модели с вшитым преобразованием узла (для слияния и батчей). */
export interface BakedPart {
  geometry: BufferGeometry;
  material: Material;
}

const REQUIRED_EXT = ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp'];

/**
 * Загруженные модели: оба GLB и каталоги. Узлы не обнуляются; экземпляр — клон узла в своей группе
 * (`instance`). Для слияния/батчей — геометрия с вшитым узлом (`baked`).
 */
export class ModelLibrary {
  readonly materials = new Map<string, Material>();
  readonly catalog = new Map<string, CatalogEntry>();
  private readonly nodes = new Map<string, Object3D>();
  private readonly bakedCache = new Map<string, BakedPart[]>();
  private readonly textures = new Set<Texture>();

  static async load(maxAnisotropy = 1): Promise<ModelLibrary> {
    const lib = new ModelLibrary();
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    // Ф3д: файлы качаются и разбираются параллельно (до game_ready), а в библиотеку складываются строго в порядке `files`:
    // при совпадении имён побеждает первый файл, как и раньше
    const loaded = await Promise.all(
      style.render3d.models.files.map(async (f) => {
        const [gltf, cat] = await Promise.all([
          loader.loadAsync(modelUrl(f.file)),
          fetch(modelUrl(f.catalog)).then((r) => r.json() as Promise<{ models: Record<string, CatalogEntry> }>),
        ]);
        return { f, gltf, cat };
      }),
    );
    for (const { f, gltf, cat } of loaded) {
      const used: string[] = (gltf.parser.json.extensionsRequired as string[] | undefined) ?? [];
      for (const e of REQUIRED_EXT) if (!used.includes(e)) throw new Error(`${f.file}: нет расширения ${e}`);
      for (const [n, c] of Object.entries(cat.models)) lib.catalog.set(n, c);
      for (const child of gltf.scene.children) lib.nodes.set(child.name, child);
      gltf.scene.traverse((o) => {
        if (!(o instanceof Mesh)) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          if (!lib.materials.has(m.name)) lib.materials.set(m.name, m);
          const t = (m as MeshStandardMaterial).map;
          for (const tex of [t, (m as MeshStandardMaterial).normalMap, (m as MeshStandardMaterial).roughnessMap]) {
            if (tex) {
              tex.anisotropy = Math.min(style.render3d.models.anisotropy, maxAnisotropy);
              lib.textures.add(tex);
            }
          }
        }
      });
    }
    return lib;
  }

  /** anisotropy не выше возможностей устройства (render3d.models.anisotropy) */
  clampAnisotropy(max: number): void {
    for (const t of this.textures) t.anisotropy = Math.min(style.render3d.models.anisotropy, max);
  }

  has(name: string): boolean {
    return this.nodes.has(name);
  }

  entry(name: string): CatalogEntry {
    const e = this.catalog.get(name);
    if (!e) throw new Error(`Нет модели в каталоге: ${name}`);
    return e;
  }

  /** Клон модели в своей группе: позицию и масштаб узла не трогаем, двигаем группу. */
  instance(name: string): Group {
    const node = this.nodes.get(name);
    if (!node) throw new Error(`Нет модели: ${name}`);
    const g = new Group();
    g.name = name;
    g.add(node.clone(true));
    return g;
  }

  /** Части модели с вшитым преобразованием узла, float32 (кэш). */
  baked(name: string): BakedPart[] {
    const hit = this.bakedCache.get(name);
    if (hit) return hit;
    const node = this.nodes.get(name);
    if (!node) throw new Error(`Нет модели: ${name}`);
    node.updateMatrix();
    const parts: BakedPart[] = [];
    node.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      const m = new Matrix4();
      // матрица от узла верхнего уровня до меша (у многопримитивных узлов меши — дочерние)
      let cur: Object3D | null = o;
      const chain: Object3D[] = [];
      while (cur) {
        chain.unshift(cur);
        if (cur === node) break;
        cur = cur.parent;
      }
      for (const c of chain) {
        c.updateMatrix();
        m.multiply(c.matrix);
      }
      const mat = Array.isArray(o.material) ? o.material[0]! : o.material;
      parts.push({ geometry: toFloatGeometry(o.geometry, m), material: mat });
    });
    this.bakedCache.set(name, parts);
    return parts;
  }

  /** Габарит детали из каталога (`size_u`), u. Для деталей стеллажа; границ GLB игра не читает. */
  sizeU(name: string): [number, number, number] {
    const s = this.catalog.get(name)?.size_u;
    if (!s) throw new Error(`В каталоге нет size_u: ${name}`);
    return s;
  }
}
