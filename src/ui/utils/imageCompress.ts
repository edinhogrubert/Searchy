export interface CompressedImageResult {
  dataBase64: string;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  mimeType: string;
}

/**
 * Comprime imagens 100% no navegador (custo R$ 0,00) para WebP leve
 * antes de salvar no disco local da VM Oracle Always Free.
 */
export async function compressImageFileToWebP(
  file: File,
  options?: { maxDimension?: number; quality?: number }
): Promise<CompressedImageResult> {
  const maxDimension = options?.maxDimension ?? 1080;
  const quality = options?.quality ?? 0.82;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem selecionado.'));
      el.src = objectUrl;
    });

    const naturalW = img.naturalWidth || img.width || 800;
    const naturalH = img.naturalHeight || img.height || 800;
    const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto gráfico indisponível no navegador.');
    }

    // Fundo branco suave para PNGs transparentes que viram JPEG em navegadores legados
    ctx.fillStyle = '#FFFDF9';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    let mimeType = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      mimeType = 'image/jpeg';
    }

    const base64Body = dataUrl.split(',')[1] || '';
    const compressedBytes = Math.ceil((base64Body.length * 3) / 4);

    return {
      dataBase64: dataUrl,
      originalBytes: file.size,
      compressedBytes,
      width: targetW,
      height: targetH,
      mimeType,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function formatFileBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
