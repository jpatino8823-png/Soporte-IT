// Solo lectura: descubre los modelos que hay en AWS (AppSync) y lista sus registros tal cual están allá.
import { gql, type AwsCfg } from './awsApi';

type TypeRef = { kind: string; name?: string; ofType?: TypeRef };
const T = 'kind name ofType{kind name ofType{kind name ofType{kind name}}}';
const unwrap = (t: TypeRef): TypeRef => (t.ofType ? unwrap(t.ofType) : t);

export type BrowseModel = { name: string; listField: string; fields: string[] };
export type Row = Record<string, any>;

export async function discoverModels(cfg: AwsCfg): Promise<BrowseModel[]> {
  const root = await gql<any>(cfg, `{ q: __schema { queryType { fields { name type { ${T} } } } } }`);
  // Por modelo nos quedamos con la consulta más corta (la lista normal, no las de índices secundarios).
  const best = new Map<string, string>();
  for (const f of root.q.queryType.fields as { name: string; type: TypeRef }[]) {
    const m = /^Model(.+)Connection$/.exec(unwrap(f.type).name || '');
    if (!m || !f.name.startsWith('list')) continue;
    const cur = best.get(m[1]);
    if (!cur || f.name.length < cur.length) best.set(m[1], f.name);
  }
  const out: BrowseModel[] = [];
  for (const [name, listField] of best) {
    const d = await gql<any>(cfg, `query($a:String!){ t:__type(name:$a){ fields{ name type{ ${T} } } } }`, { a: name });
    if (!d.t) continue;
    const fields = (d.t.fields as { name: string; type: TypeRef }[])
      .filter((f) => {
        const k = unwrap(f.type).kind;
        return k === 'SCALAR' || k === 'ENUM';
      })
      .map((f) => f.name);
    if (fields.length) out.push({ name, listField, fields });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

async function pages(cfg: AwsCfg, m: BrowseModel, sel: string): Promise<Row[]> {
  const rows: Row[] = [];
  let next: string | null = null;
  do {
    const d: any = await gql(cfg, `query($n:String){ x:${m.listField}(limit:500,nextToken:$n){ items{ ${sel} } nextToken } }`, { n: next });
    for (const it of d.x.items) if (it) rows.push(it);
    next = d.x.nextToken;
  } while (next);
  return rows;
}

export const countRows = async (cfg: AwsCfg, m: BrowseModel) => (await pages(cfg, m, 'id')).length;
export const listRows = (cfg: AwsCfg, m: BrowseModel) => pages(cfg, m, m.fields.join(' '));
