import { client, type RemoteAccess as RemoteRow } from './data';
import { ALL_PERMS, permsText } from './remote';

// Cada paso del permiso queda también como comentario de la solicitud (historial) y, al ser un registro nuevo,
// genera el aviso push a la otra parte.
const note = (row: RemoteRow, role: 'CLIENTE' | 'TECNICO', name: string, message: string) =>
  client.models.Comment.create({ ticketId: row.ticketId, ticketOwner: row.ticketOwner, authorName: name, authorRole: role, message }).catch(
    (e: unknown) => console.warn('No se pudo registrar el comentario', e),
  );

const check = (r: { errors?: readonly { message: string }[] | null }) => {
  if (r.errors?.length) throw new Error(r.errors[0].message);
};

/** Técnico: pide permiso al cliente para conectarse. */
export async function requestPermission(row: RemoteRow, techName: string) {
  check(
    await client.models.RemoteAccess.update({
      id: row.id,
      state: 'SOLICITADA',
      requestedAt: new Date().toISOString(),
      authorizedAt: null,
      endedAt: null,
      permissions: [],
    }),
  );
  await note(row, 'TECNICO', techName, '🖥️ Solicito conectarme a tu equipo por acceso remoto (AnyDesk). Abre esta solicitud para autorizar o rechazar. Solo autoriza si estás frente al equipo.');
}

/** Cliente: autoriza con los permisos elegidos (todos = permiso total). */
export async function authorize(row: RemoteRow, perms: string[], clientName: string) {
  check(
    await client.models.RemoteAccess.update({
      id: row.id,
      state: 'AUTORIZADA',
      authorizedAt: new Date().toISOString(),
      endedAt: null,
      permissions: perms,
    }),
  );
  await note(row, 'CLIENTE', clientName, `✅ Autorizo el acceso remoto a mi equipo: ${permsText(perms)}. Puedes conectarte ahora.`);
}

export const authorizeAll = (row: RemoteRow, clientName: string) => authorize(row, ALL_PERMS, clientName);

/** Cliente: no autoriza. */
export async function reject(row: RemoteRow, clientName: string) {
  check(await client.models.RemoteAccess.update({ id: row.id, state: 'RECHAZADA', permissions: [], endedAt: new Date().toISOString() }));
  await note(row, 'CLIENTE', clientName, '❌ No autorizo el acceso remoto por ahora.');
}

/** Cliente o técnico: termina la sesión y retira el permiso. */
export async function endSession(row: RemoteRow, role: 'CLIENTE' | 'TECNICO', name: string) {
  check(await client.models.RemoteAccess.update({ id: row.id, state: 'FINALIZADA', permissions: [], endedAt: new Date().toISOString() }));
  await note(row, role, name, role === 'CLIENTE' ? '🔒 Retiré el permiso de acceso remoto.' : '🔒 Sesión de acceso remoto finalizada.');
}
