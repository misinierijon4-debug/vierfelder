// Isolated embedded PostgreSQL. Never connects to production.
// Usage: node scripts/check-mahlzeiten-rls.mjs <absolute path to @electric-sql/pglite/dist/index.js>
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const { PGlite } = await import(process.argv[2] ? pathToFileURL(process.argv[2]).href : '@electric-sql/pglite')
const db = new PGlite()
const erijon = '11111111-1111-4111-8111-111111111111'
const koray = '22222222-2222-4222-8222-222222222222'
const fremd = '33333333-3333-4333-8333-333333333333'
const doener = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const shake = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
const reis = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
try {
  await db.exec(`create role authenticated; create role anon; create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    create table public.profile(id uuid primary key, person text);
    grant select on public.profile to authenticated;
    insert into auth.users values ('${erijon}'),('${koray}'),('${fremd}');
    insert into profile values ('${erijon}','erijon'),('${koray}','koray');`)
  await db.exec(
    await readFile(new URL('../supabase/migrations/20261211120000_mahlzeiten.sql', import.meta.url), 'utf8'),
  )
  const als = async (id, rolle = 'authenticated') => {
    await db.exec(`reset role; set role ${rolle};`)
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id])
  }
  const lege = (id, user, name = 'Döner mit Pommes', kcal = 1050, protein = 45, quelle = 'eni') =>
    db.query(
      'insert into mahlzeiten(id,user_id,tag,name,kcal,protein,quelle) values ($1,$2,$3,$4,$5,$6,$7)',
      [id, user, '2026-12-11', name, kcal, protein, quelle],
    )

  // eigene mahlzeit anlegen, wie ENIs karte es tut; dieselbe id noch einmal ist ein konflikt, kein zweiter eintrag
  await als(erijon)
  await lege(doener, erijon)
  await assert.rejects(lege(doener, erijon), (fehler) => fehler.code === '23505')
  await lege(shake, erijon, 'Proteinshake', 150, null, 'getippt')
  assert.deepEqual(
    (await db.query('select name, kcal, protein, quelle from mahlzeiten order by kcal')).rows,
    [
      { name: 'Proteinshake', kcal: 150, protein: null, quelle: 'getippt' },
      { name: 'Döner mit Pommes', kcal: 1050, protein: 45, quelle: 'eni' },
    ],
  )
  // ändern und löschen gehen für die eigene zeile
  assert.equal(
    (await db.query('update mahlzeiten set kcal=900 where id=$1 returning id', [doener])).rows.length,
    1,
  )
  assert.equal((await db.query('delete from mahlzeiten where id=$1 returning id', [shake])).rows.length, 1)

  // für die andere person schreiben geht nicht
  await assert.rejects(lege(reis, koray))

  // koray sieht erijons essen nicht und kann es weder ändern noch löschen
  await als(koray)
  assert.equal((await db.query('select * from mahlzeiten')).rows.length, 0, 'koray sieht erijons mahlzeiten nicht')
  assert.equal(
    (await db.query('update mahlzeiten set kcal=1 where id=$1 returning id', [doener])).rows.length,
    0,
  )
  assert.equal((await db.query('delete from mahlzeiten where id=$1 returning id', [doener])).rows.length, 0)
  await lege(reis, koray, 'Reis mit Hähnchen', 700, 50)
  assert.equal((await db.query('select * from mahlzeiten')).rows.length, 1)
  // eine fremde zeile lässt sich nicht übernehmen
  await assert.rejects(db.query('update mahlzeiten set user_id=$2 where id=$1', [reis, erijon]))

  // wer nicht zum duell gehört, legt nichts an; anon kommt gar nicht an die tabelle
  await als(fremd)
  await assert.rejects(lege('dddddddd-dddd-4ddd-8ddd-dddddddddddd', fremd))
  await als(erijon, 'anon')
  await assert.rejects(db.query('select * from mahlzeiten'))

  // die prüfungen der tabelle halten unsinn draussen
  await als(erijon)
  await assert.rejects(db.query("update mahlzeiten set name='   ' where id=$1", [doener]))
  await assert.rejects(db.query('update mahlzeiten set name=$2 where id=$1', [doener, 'x'.repeat(81)]))
  await assert.rejects(db.query('update mahlzeiten set kcal=-1 where id=$1', [doener]))
  await assert.rejects(db.query('update mahlzeiten set kcal=5001 where id=$1', [doener]))
  await assert.rejects(db.query('update mahlzeiten set protein=501 where id=$1', [doener]))
  await assert.rejects(db.query("update mahlzeiten set quelle='waage' where id=$1", [doener]))

  // den zeitpunkt der eintragung setzt die datenbank, der client verschiebt ihn nicht
  await db.query(
    "insert into mahlzeiten(id,user_id,tag,name,kcal,erstellt) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',$1,'2026-12-11','Apfel',80,'2000-01-01')",
    [erijon],
  )
  const [{ frisch }] = (
    await db.query("select erstellt > '2020-01-01' as frisch from mahlzeiten where name='Apfel'")
  ).rows
  assert.equal(frisch, true, 'erstellt kommt von der datenbank')
  await db.query("update mahlzeiten set erstellt='2000-01-01', kcal=95 where name='Apfel'")
  const [{ bleibt }] = (
    await db.query("select erstellt > '2020-01-01' as bleibt from mahlzeiten where name='Apfel'")
  ).rows
  assert.equal(bleibt, true, 'erstellt bleibt beim ändern')

  console.log('PASS: mahlzeiten — nur eigene zeilen, nur duellkonten, anon ohne zugriff, prüfungen und zeitpunkt greifen')
} finally {
  await db.close()
}
