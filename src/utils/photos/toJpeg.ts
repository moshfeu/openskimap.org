const JPEG_QUALITY = 0.92;

export interface JpegFile {
  blob: Blob;
  fileName: string;
  // True when the picture was made again, which drops the details in the file
  converted: boolean;
}

const isJpeg = (file: File) =>
  file.type === "image/jpeg" || /\.jpe?g$/i.test(file.name);

const isHeic = (file: File) =>
  /^image\/hei[cf]/.test(file.type) || /\.hei[cf]$/i.test(file.name);

// Safari can read HEIC by itself
async function convertInBrowser(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No picture"))),
      "image/jpeg",
      JPEG_QUALITY,
    ),
  );
}

// Other browsers need a decoder, which is large, so it loads only when used
async function convertWithDecoder(file: File): Promise<Blob> {
  const { heicTo } = await import("heic-to");
  return heicTo({ blob: file, type: "image/jpeg", quality: JPEG_QUALITY });
}

// Gives the photo as a JPEG, which every browser can show
export async function toJpeg(file: File): Promise<JpegFile> {
  if (isJpeg(file)) {
    return { blob: file, fileName: file.name, converted: false };
  }
  if (!isHeic(file)) {
    throw new Error("Choose a JPEG or HEIC photo.");
  }
  const blob = await convertInBrowser(file).catch(() =>
    convertWithDecoder(file),
  );
  return {
    blob,
    fileName: file.name.replace(/\.hei[cf]$/i, "") + ".jpg",
    converted: true,
  };
}
