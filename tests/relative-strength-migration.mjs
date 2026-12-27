// CI installs PGlite separately; the production application has no SQL runtime dependency.
// npm install --prefix .v4-sql-check --no-save --package-lock=false @electric-sql/pglite@0.5.8
// node tests/relative-strength-migration.mjs
import {PGlite} from '../.v4-sql-check/node_modules/@electric-sql/pglite/dist/index.js'
import {pgcrypto} from '../.v4-sql-check/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const db=new PGlite({extensions:{pgcrypto}})
const call=async(symbol,to=null)=>JSON.parse((await db.query('select public.relative_strength_series($1,$2)::text as result',[symbol,to])).rows[0].result)
try{
  await db.exec(`create schema extensions;create schema auth;create schema storage;
   create role authenticated;create role anon;create role service_role bypassrls;
   create table auth.users(id uuid primary key,email text);
   create table storage.buckets(id text primary key,name text not null,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(bucket_id text not null,name text not null,metadata jsonb);
   alter table storage.objects enable row level security;
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   create function auth.role() returns text language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claim.role',true),''),current_user)$$;
   grant usage on schema auth,extensions to authenticated,service_role;
   grant execute on all functions in schema auth to authenticated,service_role;`)
  for(const file of ['20260909010000_phase1_foundation.sql','20261012030000_canonical_price_basis_and_universe.sql'])
    await db.exec(await readFile('supabase/migrations/'+file,'utf8'))
  await db.exec(await readFile('supabase/migrations/20261227010000_relative_strength_series.sql','utf8'))
  await db.exec(`
   insert into public.symbols(symbol,company_name,sector,exchange,active) values
    ('FPT','Công ty FPT','CNTT','HOSE',true),('OLD','Đã ngừng','Khác','HOSE',false);
   -- The newest index vendor is VCI_DIRECT, so the older KBS row is not part of the window.
   insert into public.market_index_prices(index_id,trading_date,open,high,low,close,volume,source) values
    (1,'2021-01-04',1100,1100,1100,1100,10,'KBS_PUBLIC'),
    (1,'2021-01-05',1100,1110,1100,1105,10,'VCI_DIRECT'),
    (1,'2021-01-06',1105,1115,1105,1110,10,'VCI_DIRECT'),
    (1,'2021-01-07',1110,1120,1110,1115,10,'VCI_DIRECT'),
    (1,'2021-01-08',1115,1125,1115,1120,10,'VCI_DIRECT'),
    (1,'2021-01-11',1120,1130,1120,1125,10,'VCI_DIRECT');
   insert into public.daily_prices(symbol_id,trading_date,open,high,low,close,volume,source,price_basis,quality_status,data_revision) values
    (1,'2021-01-04',100,100,100,100,10,'VCI_DIRECT','VENDOR_CORPORATE_ACTION_ADJUSTED','VALID','R2'),
    (1,'2021-01-05',102,102,102,102,10,'VCI_DIRECT','VENDOR_CORPORATE_ACTION_ADJUSTED','VALID','R2'),
    (1,'2021-01-06',104,104,104,104,10,'VCI_DIRECT','VENDOR_CORPORATE_ACTION_ADJUSTED','WARNING','R2'),
    (1,'2021-01-07',999,999,999,999,10,'VCI_DIRECT','VENDOR_CORPORATE_ACTION_ADJUSTED','VALID','R1'),
    (1,'2021-01-08',108,108,108,108,10,'VCI_DIRECT','VENDOR_CORPORATE_ACTION_ADJUSTED','VALID','R2'),
    (1,'2021-01-11',50,50,50,50,10,'VCI_DIRECT','VENDOR_CORPORATE_ACTION_ADJUSTED','REJECTED','R2');`)
  const full=await call('fpt')
  assert.equal(full.symbol,'FPT')
  assert.deepEqual(full.d,['2021-01-05','2021-01-06','2021-01-08'])
  assert.deepEqual(full.p,[102,104,108])
  assert.deepEqual(full.i,[1105,1110,1120])
  assert.deepEqual(full.missing,['2021-01-07','2021-01-11'])
  assert.equal(full.stock_first,'2021-01-04')
  assert.equal(full.first,'2021-01-05')
  assert.equal(full.last,'2021-01-08')
  assert.equal(full.revision,'R2')
  assert.equal(full.price_source,'VCI_DIRECT')
  assert.equal(full.index_source,'VCI_DIRECT')
  const capped=await call('FPT','2021-01-06')
  assert.deepEqual(capped.d,['2021-01-05','2021-01-06'])
  assert.deepEqual(capped.missing,[])
  const inactive=await call('OLD')
  assert.equal(inactive.symbol,null)
  assert.deepEqual(inactive.d,[])
  await db.exec('set role authenticated')
  assert.deepEqual((await call('FPT')).d,['2021-01-05','2021-01-06','2021-01-08'])
  await db.exec('reset role')
  assert.equal((await db.query(`select has_function_privilege('anon','public.relative_strength_series(text,date)','execute') ok`)).rows[0].ok,false)
  assert.equal((await db.query(`select has_function_privilege('authenticated','public.relative_strength_series(text,date)','execute') ok`)).rows[0].ok,true)
  console.log('PASS: date-matched RS series, one revision, one index vendor, missing sessions, inactive symbol, RPC grants')
}finally{await db.close()}
