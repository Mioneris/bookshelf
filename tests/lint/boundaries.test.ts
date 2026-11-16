import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// Мутации границ слоёв: нарушение краснит линтер (architecture.md «Слои», PLATFORM §2.1, §4).
const eslint = new ESLint({ cwd: process.cwd() });
async function errors(filePath: string, code: string): Promise<string[]> {
  const [r] = await eslint.lintText(code, { filePath });
  return (r?.messages ?? []).filter((m) => m.severity === 2).map((m) => `${m.ruleId}: ${m.message}`);
}

describe('ESLint: границы слоёв', () => {
  it('three в домене краснит', async () => {
    expect((await errors('src/domain/x.ts', "import { Vector3 } from 'three';\nexport const v = Vector3;\n")).join()).toContain('no-restricted-imports');
  });
  it('Rapier в домене и в портах краснит', async () => {
    for (const f of ['src/domain/x.ts', 'src/platform/x.ts', 'src/layout/x.ts']) {
      expect(await errors(f, "import R from '@dimforge/rapier3d-compat';\nexport const r = R;\n")).not.toEqual([]);
    }
  });
  it('window / document в домене, раскладке и портах краснит', async () => {
    for (const f of ['src/domain/x.ts', 'src/layout/x.ts', 'src/platform/x.ts']) {
      expect(await errors(f, 'export const w = window.innerWidth;\n')).not.toEqual([]);
      expect(await errors(f, 'export const d = document.title;\n')).not.toEqual([]);
    }
  });
  it('Bridge вне src/services/playgama краснит', async () => {
    for (const f of ['src/scene/x.ts', 'src/domain/x.ts', 'src/platform/x.ts', 'src/physics/x.ts', 'src/app/x.ts']) {
      expect(await errors(f, "import bridge from '@playgama/bridge';\nexport const b = bridge;\n"), f).not.toEqual([]);
    }
    expect(await errors('src/scene/x.ts', "import { createPlaygamaServices } from '../services/playgama/adapter';\nexport const c = createPlaygamaServices;\n")).not.toEqual([]);
    expect(await errors('src/platform/x.ts', "import { initPlaygama } from '../services/playgama/init';\nexport const c = initPlaygama;\n")).not.toEqual([]);
  });
  it('localStorage / sessionStorage / indexedDB / cookie во всём src краснит', async () => {
    for (const f of ['src/scene/x.ts', 'src/app/x.ts', 'src/services/playgama/x.ts', 'src/dev/x.ts']) {
      expect(await errors(f, "localStorage.setItem('a', 'b');\n"), f).not.toEqual([]);
      expect(await errors(f, "window.sessionStorage.getItem('a');\n"), f).not.toEqual([]);
      expect(await errors(f, 'export const d = indexedDB;\n'), f).not.toEqual([]);
      expect(await errors(f, "document.cookie = 'a=b';\n"), f).not.toEqual([]);
    }
  });
  it('visibilitychange напрямую краснит', async () => {
    expect(await errors('src/app/x.ts', "document.addEventListener('visibilitychange', () => undefined);\n")).not.toEqual([]);
  });
  it('допустимое — зелёное', async () => {
    expect(await errors('src/scene/x.ts', "import { Vector3 } from 'three';\nexport const v = Vector3;\n")).toEqual([]);
    expect(await errors('src/physics/x.ts', "import R from '@dimforge/rapier3d-compat';\nexport const r = R;\n")).toEqual([]);
    expect(await errors('src/services/playgama/x.ts', "export const w = window.location.hostname;\n")).toEqual([]);
    expect(await errors('src/app/x.ts', "import { initPlaygama } from '../services/playgama/init';\nexport const i = initPlaygama;\nexport const w = window.innerWidth;\n")).toEqual([]);
    expect(await errors('src/domain/x.ts', 'export const a = 1;\n')).toEqual([]);
  });
});
