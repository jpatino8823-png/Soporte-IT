import { client } from './data';
import { uploadFile } from './offline';

export type PhotoKind = 'REPORTE' | 'ANTES' | 'DESPUES' | 'COMPROBANTE';

export const MAX_PHOTOS = 6; // por envío

// Reduce la foto (lado mayor 1600 px, JPEG) para que suba rápido incluso con datos móviles.
export async function compressImage(file: File, maxSide = 1600, quality = 0.8): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('No se pudo procesar la imagen.'))),
      'image/jpeg',
      quality,
    ),
  );
}

export async function uploadPhotos(
  files: File[],
  ticket: { id: string; owner: string },
  kind: PhotoKind,
): Promise<void> {
  for (const file of files) {
    const blob = await compressImage(file);
    const path = `fotos/${ticket.id}/${crypto.randomUUID()}.jpg`;
    await uploadFile(path, blob, 'image/jpeg');
    const { errors } = await client.models.Photo.create({
      ticketId: ticket.id,
      ticketOwner: ticket.owner,
      kind,
      path,
    });
    if (errors?.length) throw new Error(errors[0].message);
  }
}

// Sube la foto del comprobante ACH, la registra como foto de la solicitud y devuelve su ruta en Storage.
export async function uploadProof(file: File, ticket: { id: string; owner: string }): Promise<string> {
  const blob = await compressImage(file);
  const path = `fotos/${ticket.id}/${crypto.randomUUID()}.jpg`;
  await uploadFile(path, blob, 'image/jpeg');
  const { errors } = await client.models.Photo.create({
    ticketId: ticket.id,
    ticketOwner: ticket.owner,
    kind: 'COMPROBANTE',
    path,
  });
  if (errors?.length) throw new Error(errors[0].message);
  return path;
}

// Sube fotos de un equipo del inventario (fotos/equipos/<idEquipo>/...) y las registra.
export async function uploadEquipmentPhotos(files: File[], equipmentId: string): Promise<void> {
  for (const file of files) {
    const blob = await compressImage(file);
    const path = `fotos/equipos/${equipmentId}/${crypto.randomUUID()}.jpg`;
    await uploadFile(path, blob, 'image/jpeg');
    const { errors } = await client.models.EquipmentPhoto.create({ equipmentId, path });
    if (errors?.length) throw new Error(errors[0].message);
  }
}
