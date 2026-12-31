/**
 * Configuración de la marca institucional usada en los documentos.
 *
 * Vive en un módulo ligero para que pantallas como el login puedan leerla sin
 * cargar las librerías de generación de PDF.
 */

export interface CompanyBrandInfo {
  name: string;
  subtitle: string;
  location?: string;
  ruc?: string;
}

export const defaultCompanyBrand: CompanyBrandInfo = import.meta.env?.VITE_DEMO_MODE === 'true' ? {
  name: 'Cooperativa Horizonte · Demostración',
  subtitle: 'Padrón vehicular de prueba',
  location: 'Ciudad de ejemplo',
  ruc: '00000000000',
} : {
  name: 'ASOCIACIÓN CENTRAL DE TRANSPORTES EN MOTOTAXIS',
  subtitle: 'SISTEMA INTEGRAL DE GESTIÓN DE PADRÓN VEHICULAR',
  location: 'SAN JUAN DE LURIGANCHO - LIMA, PERÚ',
  ruc: '20549281742',
};

let demoBrand = defaultCompanyBrand;

// Obtiene la configuración de marca guardada en localStorage o default
export function getStoredCompanyBrand(): CompanyBrandInfo {
  if (import.meta.env?.VITE_DEMO_MODE === 'true') return {...demoBrand};
  try {
    const raw = localStorage.getItem('padron_company_brand');
    if (raw) {
      const stored = JSON.parse(raw) as Partial<CompanyBrandInfo>;
      // Compatibilidad: versiones anteriores guardaban el RUC con el prefijo
      // "RUC:" y la interfaz ya lo muestra en el membrete.
      if (typeof stored.ruc === 'string') {
        stored.ruc = stored.ruc.replace(/^\s*RUC\s*:?\s*/i, '');
      }
      return { ...defaultCompanyBrand, ...stored };
    }
  } catch {
    // fallback
  }
  return defaultCompanyBrand;
}

// Guarda la configuración de la empresa
export function setStoredCompanyBrand(info: CompanyBrandInfo) {
  if (import.meta.env?.VITE_DEMO_MODE === 'true') {
    demoBrand = {...info};
    return;
  }
  try {
    localStorage.setItem('padron_company_brand', JSON.stringify(info));
  } catch {
    // ignore
  }
}
