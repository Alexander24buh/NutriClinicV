import { COMMON_DRUGS_CATALOG } from '../data/drugFoodInteractions.js';
import { getValidAuthSession } from '../lib/supabase.js';

export const MAX_IMAGE_WIDTH = 1600;
export const MAX_IMAGE_HEIGHT = 3200;
export const IMAGE_JPEG_QUALITY = 0.8;
// 3 MB binarios (~4.0 MiB en JSON+Base64) garantiza compatibilidad real con el techo de 4.5 MB de Vercel
export const MAX_PDF_BYTES = 3 * 1024 * 1024;
const SAFE_IMAGE_BYTES = 2.5 * 1024 * 1024;

const SUPPORTED_IMAGE_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function inferMimeType(file) {
  const rawType = String(file?.type || '').trim().toLowerCase();
  const name = String(file?.name || '').toLowerCase();

  // Bloquear explícitamente SVG (vectorial potencialmente inseguro / no fotográfico)
  if (rawType === 'image/svg+xml' || name.endsWith('.svg')) {
    return '';
  }

  if (rawType === 'image/jpg') return 'image/jpeg';
  if (rawType === 'application/pdf' || SUPPORTED_IMAGE_MIMES.has(rawType)) {
    return rawType;
  }

  if (name.endsWith('.pdf')) return 'application/pdf';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';

  // Permitir otros image/* de cámara móvil si el navegador puede decodificarlos en canvas
  if (rawType.startsWith('image/')) return rawType;
  return '';
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo abrir la imagen. Intente con formato JPG, PNG o WEBP.'));
    };
    img.src = objectUrl;
  });
}

function estimateBase64Bytes(b64) {
  if (!b64) return 0;
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - padding;
}

/**
 * Prepara una imagen (redimensiona a máx. 1600px de ancho y comprime a JPEG calidad 0.8)
 * o valida un PDF (< 3 MB binarios para cumplir el techo de 4.5 MB de Vercel tras Base64).
 */
export async function prepareDocumentForScan(file) {
  if (!file) {
    throw new Error('No se seleccionó ningún archivo.');
  }
  if (file.size === 0) {
    throw new Error('El archivo seleccionado está vacío.');
  }

  const mime = inferMimeType(file);
  if (!mime) {
    throw new Error('Formato no compatible. Seleccione una foto (JPG, PNG, WEBP) o un archivo PDF.');
  }

  if (mime === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      throw new Error(
        `El PDF pesa ${sizeMb} MB y supera el límite de 3 MB. Comprime el archivo o toma una foto de la hoja.`
      );
    }
    const dataUrl = await readFileAsDataUrl(file);
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
    if (!base64) {
      throw new Error('No se pudo codificar el archivo PDF.');
    }
    return {
      archivoBase64: base64,
      mimeType: 'application/pdf',
      originalSize: file.size,
      processedSize: file.size
    };
  }

  // Imagen: decodificar, redimensionar a máx 1600px de ancho y comprimir a JPEG 0.8
  let source = null;
  let naturalWidth = 0;
  let naturalHeight = 0;
  let shouldCloseBitmap = false;
  let canvas = null;

  try {
    if (typeof createImageBitmap === 'function') {
      try {
        source = await createImageBitmap(file);
        naturalWidth = source.width;
        naturalHeight = source.height;
        shouldCloseBitmap = typeof source.close === 'function';
      } catch {
        source = await loadImageElement(file);
        naturalWidth = source.naturalWidth || source.width;
        naturalHeight = source.naturalHeight || source.height;
      }
    } else {
      source = await loadImageElement(file);
      naturalWidth = source.naturalWidth || source.width;
      naturalHeight = source.naturalHeight || source.height;
    }

    if (!naturalWidth || !naturalHeight) {
      throw new Error('La imagen seleccionada no tiene dimensiones válidas.');
    }

    let scale = 1;
    if (naturalWidth > MAX_IMAGE_WIDTH) {
      scale = Math.min(scale, MAX_IMAGE_WIDTH / naturalWidth);
    }
    if (naturalHeight * scale > MAX_IMAGE_HEIGHT) {
      scale = Math.min(scale, MAX_IMAGE_HEIGHT / naturalHeight);
    }

    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Su navegador no permite procesar imágenes en este momento.');
    }

    // Fondo blanco para evitar fondos negros al convertir PNG/WEBP con transparencia a JPEG
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetWidth, targetHeight);

    let dataUrl = canvas.toDataURL('image/jpeg', IMAGE_JPEG_QUALITY);
    let base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';

    // Fallback de compresión adicional si la imagen sigue superando el margen seguro para Vercel
    if (estimateBase64Bytes(base64) > SAFE_IMAGE_BYTES) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.68);
      base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
    }

    if (!base64) {
      throw new Error('No se pudo comprimir la imagen para el escáner.');
    }

    const processedSize = estimateBase64Bytes(base64);
    if (processedSize > MAX_PDF_BYTES) {
      throw new Error('La imagen comprimida sigue superando el límite de 3 MB. Intente recortar la hoja.');
    }

    return {
      archivoBase64: base64,
      mimeType: 'image/jpeg',
      width: targetWidth,
      height: targetHeight,
      originalSize: file.size,
      processedSize
    };
  } finally {
    if (canvas) {
      // Liberar memoria gráfica en iOS Safari / móviles tras escaneos repetidos
      canvas.width = 0;
      canvas.height = 0;
    }
    if (shouldCloseBitmap && source) {
      try {
        source.close();
      } catch {
        // noop
      }
    }
  }
}

/**
 * Comprime/valida el archivo en el cliente y consulta POST /api/escanear-documento.
 * - Cuando Supabase Auth está configurado, obtiene un JWT vigente (renovándolo si está próximo a vencer)
 *   y reintenta automáticamente una vez tras HTTP 401 con refreshSession() forzado.
 * - Cuando Supabase no está configurado (modo local), permite usar el escáner sin sesión en la nube.
 */
export async function scanClinicalDocument({ file, tipo, signal }) {
  const prepared = await prepareDocumentForScan(file);
  if (signal?.aborted) {
    const abortErr = new Error('Escaneo cancelado.');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  const auth = await getValidAuthSession();
  if (auth.configured && !auth.accessToken) {
    const authErr = new Error(
      auth.error || 'Tu sesión ha expirado o no está activa. Inicia sesión nuevamente para utilizar el escáner clínico.'
    );
    authErr.code = auth.networkError ? 'AUTH_NETWORK' : 'AUTH_EXPIRED';
    throw authErr;
  }

  const payloadBody = JSON.stringify({
    archivoBase64: prepared.archivoBase64,
    mimeType: prepared.mimeType,
    tipo
  });

  const postScan = async (accessToken) => {
    const headers = { 'Content-Type': 'application/json' };
    if (accessToken) {
      headers.Authorization = `Bearer ${accessToken}`;
    }
    try {
      return await fetch('/api/escanear-documento', {
        method: 'POST',
        headers,
        body: payloadBody,
        signal
      });
    } catch (err) {
      if (err?.name === 'AbortError') throw err;
      throw new Error('No se pudo conectar con el servidor de escáner. Verifica tu conexión a internet e intenta nuevamente.');
    }
  };

  let res = await postScan(auth.accessToken);

  // Recuperación automática: si el servidor rechaza el JWT (p. ej. tras cámara en segundo plano), renovar y reintentar 1 vez
  if (res.status === 401 && auth.configured && !signal?.aborted) {
    const refreshed = await getValidAuthSession({ forceRefresh: true });
    if (signal?.aborted) {
      const abortErr = new Error('Escaneo cancelado.');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    if (refreshed.accessToken) {
      res = await postScan(refreshed.accessToken);
    } else if (refreshed.networkError) {
      const netErr = new Error(
        refreshed.error || 'No se pudo renovar tu sesión por un problema de conexión. Verifica tu internet e intenta nuevamente.'
      );
      netErr.code = 'AUTH_NETWORK';
      throw netErr;
    }
  }

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    if (res.status === 401) {
      const expErr = new Error(
        data?.error || 'Tu sesión ha expirado o no es válida. Inicia sesión nuevamente para utilizar el escáner clínico.'
      );
      expErr.code = 'AUTH_EXPIRED';
      throw expErr;
    }
    if (res.status === 413) {
      throw new Error(
        data?.error ||
          'El archivo supera el límite permitido de 3 MB. Intenta con un PDF más liviano o toma una foto de la hoja.'
      );
    }
    throw new Error(
      data?.error || `No se pudo analizar el documento en este momento (error ${res.status}).`
    );
  }

  if (!data || typeof data !== 'object') {
    throw new Error('Respuesta inesperada del servidor de escáner.');
  }

  return data;
}

function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

// Palabras clave afinadas para asignar categorías sin disparar falsas alertas de otras clases farmacológicas
const CATEGORY_KEYWORDS = [
  {
    categoria: 'Quelante de fósforo',
    keywords: ['carbonato de calcio', 'acetato de calcio', 'sevelamer', 'lantano', 'quelante']
  },
  {
    categoria: 'Estimulante de eritropoyesis',
    keywords: ['eritropoyetina', 'darbepoetina', 'epoetina']
  },
  {
    categoria: 'Hipoglucemiante / Insulina',
    keywords: [
      'metformina', 'glibenclamida', 'glimepirida', 'gliclazida', 'insulina',
      'empagliflozina', 'dapagliflozina', 'sitagliptina', 'linagliptina',
      'liraglutida', 'semaglutida', 'pioglitazona'
    ]
  },
  {
    categoria: 'Antihipertensivo',
    keywords: [
      'losartan', 'valsartan', 'irbesartan', 'telmisartan', 'candesartan',
      'enalapril', 'lisinopril', 'captopril', 'ramipril', 'perindopril',
      'amlodipino', 'nifedipino', 'espironolactona', 'furosemida',
      'hidroclorotiazida', 'clortalidona', 'atenolol', 'bisoprolol',
      'carvedilol', 'metoprolol', 'propranolol', 'prazosina', 'metildopa'
    ]
  },
  {
    categoria: 'Hipolipemiante',
    keywords: [
      'atorvastatina', 'simvastatina', 'rosuvastatina', 'pravastatina', 'lovastatina',
      'ezetimiba', 'fenofibrato', 'gemfibrozilo'
    ]
  },
  {
    categoria: 'Gastroprotector / Digestivo',
    keywords: [
      'omeprazol', 'esomeprazol', 'pantoprazol', 'lansoprazol', 'rabeprazol',
      'dexlansoprazol', 'famotidina', 'ranitidina', 'sucralfato',
      'antiacido', 'hidroxido de aluminio', 'magaldrato'
    ]
  },
  {
    categoria: 'Suplemento vitamínico/mineral',
    keywords: [
      'sulfato ferroso', 'hierro', 'acido folico', 'vitamina', 'complejo b',
      'cloruro de potasio', 'gluconato de potasio', 'citrato de potasio', 'suplemento de potasio',
      'citrato de magnesio', 'oxido de magnesio', 'sulfato de magnesio', 'suplemento de magnesio',
      'citrato de calcio', 'suplemento de calcio', 'zinc', 'omega', 'prenatal',
      'multivitamin', 'cianocobalamina', 'colecalciferol', 'calcitriol',
      'ensure', 'glucerna', 'suplemento'
    ]
  }
];

function inferCategory(nombre) {
  const norm = normalizeText(nombre);
  if (!norm) return 'Otro';

  // 1. Coincidencia directa con catálogo clínico existente
  for (const item of COMMON_DRUGS_CATALOG) {
    const baseName = normalizeText(item.nombre).split('(')[0].trim();
    if (baseName && norm.includes(baseName)) {
      return item.categoria;
    }
  }

  // 2. Coincidencia por principios activos habituales
  for (const group of CATEGORY_KEYWORDS) {
    if (group.keywords.some(kw => norm.includes(kw))) {
      return group.categoria;
    }
  }

  return 'Otro';
}

function inferMealRelation(dosisYFrecuencia) {
  const norm = normalizeText(dosisYFrecuencia);
  if (!norm) return 'indiferente';
  if (norm.includes('ayuna') || norm.includes('antes del desayuno')) {
    return 'en_ayunas';
  }
  if (
    norm.includes('con comida') ||
    norm.includes('con las comidas') ||
    norm.includes('con alimento') ||
    norm.includes('con los alimentos') ||
    norm.includes('despues de comer') ||
    norm.includes('primer bocado')
  ) {
    return 'con_comidas';
  }
  if (norm.includes('separado') || norm.includes('lejos de comida')) {
    return 'separado_comidas';
  }
  return 'indiferente';
}

/**
 * Convierte un medicamento extraído por /api/escanear-documento al formato exacto de p.gen.medList.
 */
export function mapScannedMedicationToEntry(med) {
  const nombre = String(med?.nombre || '').trim();
  const dosis = String(med?.dosis || '').trim();
  const frecuencia = String(med?.frecuencia || '').trim();
  const via = String(med?.via || '').trim();

  const dosisFrecuencia = [dosis, frecuencia].filter(Boolean).join(' · ');
  const observacion = via ? `Vía: ${via}` : '';

  return {
    id: 'med-' + Math.random().toString(36).slice(2, 9),
    nombre,
    categoria: inferCategory(nombre),
    dosisFrecuencia,
    relacionComidas: inferMealRelation(`${dosis} ${frecuencia}`),
    tiemposComida: [],
    observacion
  };
}

export function buildMedicationDedupKey(med) {
  return `${normalizeText(med?.nombre)}|${normalizeText(med?.dosisFrecuencia)}`;
}
