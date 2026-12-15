// Compresión de fotos en el navegador antes de subirlas (fotos de los trabajos y del vehículo). Solo la usan
// componentes de cliente: necesita `document` y `createImageBitmap`.

/** Lado máximo de las fotos comprimidas. */
const MAX_SIDE = 1600;

/** Reduce una foto a JPEG de `maxSide` px (1600 por defecto) como mucho. Si el navegador no sabe abrirla (p. ej. HEIC en Chrome), la deja igual. */
export async function compressImage(file: File, maxSide: number = MAX_SIDE): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    return blob ? new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
  } catch {
    return file;
  }
}
