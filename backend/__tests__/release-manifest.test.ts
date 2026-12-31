import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildReleasePlan } from '../../scripts/build-latest-json.mjs';

let fixtureDir = '';

function file(name: string, content = 'x') {
  const filePath = join(fixtureDir, name);
  writeFileSync(filePath, content, 'utf8');
  return { name, path: filePath };
}

describe('buildReleasePlan (manifiesto latest.json del updater)', () => {
  beforeAll(() => {
    fixtureDir = mkdtempSync(join(tmpdir(), 'pv-release-plan-'));
  });

  afterAll(() => {
    rmSync(fixtureDir, { recursive: true, force: true });
  });

  it('genera el manifiesto con nombres ASCII y las firmas de cada plataforma', () => {
    const files = [
      file('Padrón Vehicular_0.2.0_x64-setup.exe'),
      file('Padrón Vehicular_0.2.0_x64-setup.exe.sig', 'SIG_WIN\n'),
      file('Padrón Vehicular_0.2.0_x64_en-US.msi'),
      file('Padrón Vehicular_0.2.0_x64_en-US.msi.sig', 'SIG_MSI'),
      file('padron-vehicular_0.2.0_amd64.AppImage'),
      file('padron-vehicular_0.2.0_amd64.AppImage.sig', 'SIG_LINUX'),
      file('padron-vehicular_0.2.0_amd64.deb'),
      file('Padrón Vehicular.app.tar.gz'),
      file('Padrón Vehicular.app.tar.gz.sig', 'SIG_MAC'),
      file('Padrón Vehicular_0.2.0_aarch64.dmg'),
    ];

    const plan = buildReleasePlan({
      files,
      version: '0.2.0',
      tag: 'v0.2.0',
      repo: 'wanglingtech/PV_Padron_Vehicular',
      notes: 'Notas de prueba',
      pubDate: '2026-01-02T03:04:05.000Z',
      darwinArch: 'aarch64',
    });

    expect(plan.manifest).toEqual({
      version: '0.2.0',
      notes: 'Notas de prueba',
      pub_date: '2026-01-02T03:04:05.000Z',
      platforms: {
        'windows-x86_64': {
          signature: 'SIG_WIN',
          url: 'https://github.com/wanglingtech/PV_Padron_Vehicular/releases/download/v0.2.0/padron-vehicular_0.2.0_x64-setup.exe',
        },
        'linux-x86_64': {
          signature: 'SIG_LINUX',
          url: 'https://github.com/wanglingtech/PV_Padron_Vehicular/releases/download/v0.2.0/padron-vehicular_0.2.0_amd64.AppImage',
        },
        'darwin-aarch64': {
          signature: 'SIG_MAC',
          url: 'https://github.com/wanglingtech/PV_Padron_Vehicular/releases/download/v0.2.0/padron-vehicular_0.2.0_aarch64.app.tar.gz',
        },
      },
    });
    expect(plan.files).toContain('padron-vehicular_0.2.0_x64.msi');
    expect(plan.files).toContain('padron-vehicular_0.2.0_amd64.deb');
    expect(plan.files).toContain('padron-vehicular_0.2.0_aarch64.dmg');
    expect(plan.files.every((name) => /^[\x20-\x7e]+$/.test(name))).toBe(true);
  });

  it('falla si falta la firma de un paquete del updater', () => {
    const files = [
      file('Padrón Vehicular_0.2.0_x64-setup.exe'),
      file('Padrón Vehicular_0.2.0_x64-setup.exe.sig', 'SIG_WIN'),
      file('padron-vehicular_0.2.0_amd64.AppImage'),
    ];
    expect(() =>
      buildReleasePlan({
        files,
        version: '0.2.0',
        tag: 'v0.2.0',
        repo: 'wanglingtech/PV_Padron_Vehicular',
      })
    ).toThrow(/Falta la firma .*AppImage\.sig/);
  });

  it('exige --darwin-arch cuando hay artefactos de macOS y respeta --base-url', () => {
    const baseFiles = [
      file('Padrón Vehicular_0.2.0_x64-setup.exe'),
      file('Padrón Vehicular_0.2.0_x64-setup.exe.sig', 'SIG_WIN'),
      file('padron-vehicular_0.2.0_amd64.AppImage'),
      file('padron-vehicular_0.2.0_amd64.AppImage.sig', 'SIG_LINUX'),
    ];
    expect(() =>
      buildReleasePlan({
        files: [...baseFiles, file('Padrón Vehicular_0.2.0_aarch64.dmg')],
        version: '0.2.0',
        tag: 'v0.2.0',
        repo: 'owner/repo',
      })
    ).toThrow(/--darwin-arch/);

    const plan = buildReleasePlan({
      files: baseFiles,
      version: '0.2.0',
      tag: 'v0.2.0',
      repo: 'owner/repo',
      baseUrl: 'https://cdn.example.org/pv/',
      pubDate: '2026-01-02T03:04:05.000Z',
    });
    expect(plan.manifest.platforms['windows-x86_64'].url).toBe(
      'https://cdn.example.org/pv/padron-vehicular_0.2.0_x64-setup.exe'
    );
    expect(Object.keys(plan.manifest.platforms)).toEqual(['windows-x86_64', 'linux-x86_64']);
  });
});
