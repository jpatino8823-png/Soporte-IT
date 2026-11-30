// Conexión con el backend de AWS Amplify (Cognito + AppSync) desde esta app. Sin librerías: fetch + GraphQL.
import type { SRow, Store } from './syncEngine';
import { SkipError } from './syncEngine';

export type AwsCfg = { url: string; region: string; clientId: string; email: string; refreshToken: string };
const KEY = 'sync-aws-cfg';
export const loadAwsCfg = (): AwsCfg | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && v.url && v.clientId ? v : null;
  } catch {
    return null;
  }
};
export const saveAwsCfg = (c: AwsCfg | null) => {
  try {
    if (c) localStorage.setItem(KEY, JSON.stringify(c));
    else localStorage.removeItem(KEY);
  } catch {
    /* sin almacenamiento */
  }
};

/** Lee `amplify_outputs.json` (lo que genera Amplify) y saca lo necesario. */
export function parseOutputs(text: string): { url: string; region: string; clientId: string } {
  const j = JSON.parse(text);
  const url = j?.data?.url;
  const region = j?.data?.aws_region || j?.auth?.aws_region;
  const clientId = j?.auth?.user_pool_client_id;
  if (!url || !region || !clientId) throw new Error('El archivo no parece un amplify_outputs.json (faltan data.url, aws_region o user_pool_client_id).');
  return { url, region, clientId };
}

async function cognito(region: string, target: string, body: any) {
  const r = await fetch(`https://cognito-idp.${region}.amazonaws.com/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${target}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(j.message || j.__type || r.status);
    if (/USER_PASSWORD_AUTH/i.test(m) || /not enabled/i.test(m)) throw new Error('Cognito no permite USER_PASSWORD_AUTH: actívalo en el App client (Authentication flows → ALLOW_USER_PASSWORD_AUTH).');
    if (/NotAuthorized/i.test(String(j.__type)) || /Incorrect/i.test(m)) throw new Error('Correo o contraseña de AWS incorrectos.');
    throw new Error(m);
  }
  return j;
}

const b64 = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
export const tokenInfo = (idToken: string): { groups: string[]; sub: string; email: string; exp: number } => {
  const p = JSON.parse(b64(idToken.split('.')[1]));
  return { groups: p['cognito:groups'] || [], sub: p.sub, email: p.email || '', exp: p.exp };
};

let cached: { token: string; exp: number } | null = null;

/** Inicia sesión por primera vez; guarda solo el token de renovación (no la contraseña). */
export async function awsSignIn(base: { url: string; region: string; clientId: string }, email: string, password: string): Promise<AwsCfg> {
  const j = await cognito(base.region, 'InitiateAuth', {
    AuthFlow: 'USER_PASSWORD_AUTH',
    ClientId: base.clientId,
    AuthParameters: { USERNAME: email, PASSWORD: password },
  });
  const a = j.AuthenticationResult;
  if (!a?.IdToken) throw new Error('AWS pidió un paso extra (cambio de contraseña o MFA). Inicia sesión una vez en la app web y vuelve a intentar.');
  if (!tokenInfo(a.IdToken).groups.includes('Tecnicos')) throw new Error('Esa cuenta de AWS no pertenece al grupo «Tecnicos».');
  cached = { token: a.IdToken, exp: tokenInfo(a.IdToken).exp };
  const cfg: AwsCfg = { ...base, email, refreshToken: a.RefreshToken };
  saveAwsCfg(cfg);
  return cfg;
}

async function idToken(cfg: AwsCfg): Promise<string> {
  if (cached && cached.exp - 60 > Date.now() / 1000) return cached.token;
  const j = await cognito(cfg.region, 'InitiateAuth', { AuthFlow: 'REFRESH_TOKEN_AUTH', ClientId: cfg.clientId, AuthParameters: { REFRESH_TOKEN: cfg.refreshToken } });
  const t = j.AuthenticationResult?.IdToken;
  if (!t) throw new Error('La sesión de AWS venció: vuelve a conectar.');
  cached = { token: t, exp: tokenInfo(t).exp };
  return t;
}

export async function gql<T = any>(cfg: AwsCfg, query: string, variables?: any): Promise<T> {
  const r = await fetch(cfg.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: await idToken(cfg) },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json().catch(() => ({}));
  if (j.errors?.length) throw new Error(j.errors.map((e: any) => e.message).join('; '));
  if (!r.ok) throw new Error(`AppSync respondió ${r.status}`);
  return j.data as T;
}

// ── Esquema remoto (introspección) ──
type TypeRef = { kind: string; name?: string; ofType?: TypeRef };
const T = 'kind name ofType{kind name ofType{kind name ofType{kind name}}}';
const unwrap = (t: TypeRef): TypeRef => (t.ofType ? unwrap(t.ofType) : t);
const unwrapName = (t: TypeRef) => unwrap(t).name || '';

export type RemoteModel = { name: string; fields: string[]; createIn: Set<string>; updateIn: Set<string>; listField: string; createField: string; updateField: string; deleteField: string };

export async function introspect(cfg: AwsCfg, models: string[]): Promise<Record<string, RemoteModel>> {
  const root = await gql<any>(cfg, `{ q: __schema { queryType { fields { name type { ${T} } } } mutationType { fields { name } } } }`);
  const qf: { name: string; type: TypeRef }[] = root.q.queryType.fields;
  const mf: string[] = root.q.mutationType.fields.map((f: any) => f.name);
  const out: Record<string, RemoteModel> = {};
  for (const m of models) {
    const list = qf.find((f) => unwrapName(f.type) === `Model${m}Connection` && f.name.startsWith('list'));
    if (!list || !mf.includes(`create${m}`) || !mf.includes(`update${m}`) || !mf.includes(`delete${m}`)) continue;
    const d = await gql<any>(
      cfg,
      `query($a:String!,$b:String!,$c:String!){ t:__type(name:$a){fields{name type{${T}}}} c:__type(name:$b){inputFields{name}} u:__type(name:$c){inputFields{name}} }`,
      { a: m, b: `Create${m}Input`, c: `Update${m}Input` },
    );
    if (!d.t) continue;
    const fields = (d.t.fields as { name: string; type: TypeRef }[]).filter((f) => {
      const base = unwrap(f.type);
      return base.kind === 'SCALAR' || base.kind === 'ENUM';
    }).map((f) => f.name);
    out[m] = {
      name: m,
      fields,
      createIn: new Set((d.c?.inputFields || []).map((x: any) => x.name)),
      updateIn: new Set((d.u?.inputFields || []).map((x: any) => x.name)),
      listField: list.name,
      createField: `create${m}`,
      updateField: `update${m}`,
      deleteField: `delete${m}`,
    };
  }
  return out;
}

// ── Dueños: el correo es el puente entre las cuentas de ambos sistemas ──
export type OwnerMap = {
  /** dueño local (uid de Firebase) → dueño remoto («sub::usuario») */
  toRemote(localOwner: string): string | null;
  /** dueño remoto → dueño local */
  toLocal(remoteOwner: string): string | null;
};
export const OWNER_KEYS = ['owner', 'ticketOwner'];

const clean = (o: Record<string, any>, allowed?: Set<string>) => {
  const r: Record<string, any> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    if (allowed && !allowed.has(k)) continue;
    r[k] = v;
  }
  return r;
};

export function remoteStore(cfg: AwsCfg, m: RemoteModel, owners: OwnerMap): Store {
  const sel = m.fields.join(' ');
  const toLocalRow = (x: any): SRow => {
    const row = clean(x) as SRow;
    for (const k of OWNER_KEYS) {
      if (row[k]) {
        const o = owners.toLocal(row[k]);
        if (!o) throw new SkipError(`${m.name}: dueño ${row[k]} sin cuenta equivalente aquí`);
        row[k] = o;
      }
    }
    return row;
  };
  const toInput = (row: SRow, allowed: Set<string>) => {
    const r = { ...row };
    for (const k of OWNER_KEYS) {
      if (r[k]) {
        const o = owners.toRemote(r[k]);
        if (!o) throw new SkipError(`${m.name}: dueño local sin cuenta equivalente en AWS`);
        r[k] = o;
      }
    }
    return clean(r, allowed);
  };
  return {
    async list() {
      const rows: SRow[] = [];
      let next: string | null = null;
      do {
        const d: any = await gql(cfg, `query($n:String){ x:${m.listField}(limit:500,nextToken:$n){ items{ ${sel} } nextToken } }`, { n: next });
        for (const it of d.x.items) {
          if (!it) continue;
          try {
            rows.push(toLocalRow(it));
          } catch (e) {
            if (!(e instanceof SkipError)) throw e;
            rows.push({ id: it.id, updatedAt: it.updatedAt, __skip: true });
          }
        }
        next = d.x.nextToken;
      } while (next);
      return rows;
    },
    async create(row) {
      const d: any = await gql(cfg, `mutation($i:Create${m.name}Input!){ x:${m.createField}(input:$i){ ${sel} } }`, { i: toInput(row, m.createIn) });
      return d.x;
    },
    async update(row) {
      const d: any = await gql(cfg, `mutation($i:Update${m.name}Input!){ x:${m.updateField}(input:$i){ ${sel} } }`, { i: toInput(row, m.updateIn) });
      return d.x;
    },
    async remove(id) {
      await gql(cfg, `mutation($i:Delete${m.name}Input!){ x:${m.deleteField}(input:$i){ id } }`, { i: { id } });
    },
  };
}
