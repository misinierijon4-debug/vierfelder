// Isolated embedded PostgreSQL end-to-end check for the mahlzeit-import bridge.
// Never connects to production.
// Usage: node scripts/check-mahlzeit-import.mjs [absolute path to @electric-sql/pglite/dist/index.js]
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { behandleMahlzeitImport } from '../supabase/functions/_shared/mahlzeitImport.ts'

const { PGlite } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '@electric-sql/pglite')
const db = new PGlite()

const ERIJON = '11111111-1111-4111-8111-111111111111'
const KORAY = '22222222-2222-4222-8222-222222222222'
const SECRET = '9'.repeat(64)
const ENDPOINT = 'https://ogxwazageufvalkocywh.supabase.co/functions/v1/mahlzeit-import'

try {
  // Set up minimal Supabase auth schema, roles, and both meal migrations.
  await db.exec(`
    create role authenticated;
    create role anon;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, anon, service_role;
    grant execute on function auth.uid() to authenticated, anon, service_role;
    create table public.profile(id uuid primary key, person text);
    grant select on public.profile to authenticated, service_role;
    insert into auth.users values ('${ERIJON}'), ('${KORAY}');
    insert into public.profile values ('${ERIJON}', 'erijon'), ('${KORAY}', 'koray');
  `)
  await db.exec(
    await readFile(new URL('../supabase/migrations/20261211120000_mahlzeiten.sql', import.meta.url), 'utf8'),
  )
  await db.exec(
    await readFile(
      new URL('../supabase/migrations/20261211150000_mahlzeiten_quelle_extern.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec('grant select, insert, update, delete on public.mahlzeiten to service_role;')

  const als = async (id, rolle = 'authenticated') => {
    await db.exec(`reset role; set role ${rolle};`)
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id ?? ''])
  }

  // Adapter matching how the deployed Edge Function talks to Postgres via service_role.
  const deps = {
    umgebung: (name) =>
      ({
        SUPABASE_URL: 'https://ogxwazageufvalkocywh.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_isolated_test',
        MAHLZEIT_IMPORT_SECRET: SECRET,
      })[name],
    jetzt: () => new Date('2026-12-11T12:00:00.000Z'),
    datenbank: () => ({
      async findePerson(person) {
        await als(null, 'service_role')
        try {
          const res = await db.query('select id from public.profile where person = $1', [person])
          return { id: res.rows[0]?.id ?? null, error: null }
        } catch (err) {
          return { id: null, error: { code: err.code, message: err.message } }
        }
      },
      async speichereMahlzeit(zeile) {
        await als(null, 'service_role')
        try {
          const res = await db.query(
            `insert into public.mahlzeiten (id, user_id, tag, name, kcal, protein, quelle)
             values ($1, $2, $3, $4, $5, $6, $7)
             returning id, tag::text as tag, name, kcal, protein, quelle, erstellt::text as erstellt`,
            [zeile.id, zeile.user_id, zeile.tag, zeile.name, zeile.kcal, zeile.protein, zeile.quelle],
          )
          return { data: res.rows[0] ?? null, error: null }
        } catch (err) {
          return { data: null, error: { code: err.code, message: err.message } }
        }
      },
    }),
  }

  const rufe = (body, headers = { 'x-mahlzeit-secret': SECRET }) =>
    behandleMahlzeitImport(
      new Request(ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      }),
      deps,
    )

  // 1. Unauthorized requests and invalid drafts are rejected without writing.
  assert.equal((await rufe({ name: 'Bowl', kcal: 700 }, {})).status, 401)
  assert.equal((await rufe({ name: 'Bowl', kcal: 700 }, { 'x-mahlzeit-secret': 'wrong' })).status, 401)
  assert.equal((await rufe({ name: '   ', kcal: 700 })).status, 400)
  assert.equal((await rufe({ name: 'Bowl', kcal: 5001 })).status, 400)
  assert.equal((await rufe({ name: 'Bowl', kcal: 700, protein: 501 })).status, 400)
  assert.equal((await rufe({ name: 'Bowl', kcal: 700, tag: '2026-02-30' })).status, 400)

  // 2. Valid external AI estimate lands in mahlzeiten for Erijon with quelle = 'extern'.
  const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const ok = await rufe({
    id,
    name: '  Hähnchen-Bowl   mit Reis ',
    kcal: 779.6,
    protein: 51.5,
  })
  assert.equal(ok.status, 201)
  const payload = await ok.json()
  assert.equal(payload.ok, true)
  assert.equal(payload.mahlzeit.id, id)
  assert.equal(payload.mahlzeit.tag, '2026-12-11')
  assert.equal(payload.mahlzeit.name, 'Hähnchen-Bowl mit Reis')
  assert.equal(payload.mahlzeit.kcal, 780)
  assert.equal(payload.mahlzeit.protein, 52)
  assert.equal(payload.mahlzeit.quelle, 'extern')

  // Duplicate id is rejected cleanly with 409.
  assert.equal((await rufe({ id, name: 'Hähnchen-Bowl mit Reis', kcal: 780 })).status, 409)

  // 3. RLS stays intact: Erijon sees and can edit/delete the imported meal; Koray and anon cannot.
  await als(ERIJON)
  const erijonRows = (await db.query('select id, name, kcal, protein, quelle from public.mahlzeiten')).rows
  assert.deepEqual(erijonRows, [
    { id, name: 'Hähnchen-Bowl mit Reis', kcal: 780, protein: 52, quelle: 'extern' },
  ])

  await als(KORAY)
  assert.equal((await db.query('select * from public.mahlzeiten')).rows.length, 0, 'koray must not see erijons meal')
  assert.equal(
    (await db.query('update public.mahlzeiten set kcal = 1 where id = $1 returning id', [id])).rows.length,
    0,
  )
  assert.equal(
    (await db.query('delete from public.mahlzeiten where id = $1 returning id', [id])).rows.length,
    0,
  )

  await als(ERIJON, 'anon')
  await assert.rejects(db.query('select * from public.mahlzeiten'))

  // 4. Constraint still blocks unknown sources while permitting eni, getippt, and extern.
  await als(ERIJON)
  await assert.rejects(db.query("update public.mahlzeiten set quelle = 'waage' where id = $1", [id]))
  assert.equal(
    (await db.query('update public.mahlzeiten set kcal = 820 where id = $1 returning id', [id])).rows.length,
    1,
  )
  assert.equal(
    (await db.query('delete from public.mahlzeiten where id = $1 returning id', [id])).rows.length,
    1,
  )

  console.log('PASS: mahlzeit-import — auth, pruefeEntwurf, quelle=extern, trigger, and RLS isolation verified')
} finally {
  await db.close()
}
