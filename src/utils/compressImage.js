/**
 * Kompresi gambar di browser menggunakan Canvas sebelum di-upload ke Supabase Storage.
 * - Mengisi latar putih agar QR code PNG transparan tidak berubah hitam saat dikonversi ke JPEG.
 * - Menurunkan kualitas secara bertahap hingga ukuran mendekati targetMaxKB.
 */
export async function compressImage(
  file,
  { maxDimension = 1280, targetMaxKB = 220, initialQuality = 0.82 } = {}
) {
  if (!file || !file.type.startsWith('image/')) {
    return file;
  }

  // Jika file sudah sangat kecil (< 120 KB), langsung kembalikan tanpa kompresi ulang
  if (file.size <= 120 * 1024) {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (err) => reject(err);
      image.src = objectUrl;
    });

    let { width, height } = img;
    if (width > maxDimension || height > maxDimension) {
      if (width >= height) {
        height = Math.round((height * maxDimension) / width);
        width = maxDimension;
      } else {
        width = Math.round((width * maxDimension) / height);
        height = maxDimension;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    // Latar putih mencegah background transparan berubah hitam pada JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const targetBytes = targetMaxKB * 1024;
    let quality = initialQuality;
    let blob = null;

    while (quality >= 0.5) {
      blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', quality)
      );
      if (!blob || blob.size <= targetBytes) break;
      quality -= 0.1;
    }

    if (!blob || blob.size >= file.size) {
      return file;
    }

    const cleanBaseName = (file.name || 'image')
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_');

    return new File([blob], `${cleanBaseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
