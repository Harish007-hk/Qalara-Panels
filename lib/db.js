import pg from "pg";
const {Pool}=pg;
const globalForDB=globalThis;
export const pool=globalForDB.qalaraPool ?? new Pool({
 connectionString:process.env.DATABASE_URL,
 max:8,
 ssl:process.env.DATABASE_URL?.includes("localhost")?false:{rejectUnauthorized:true}
});
if(process.env.NODE_ENV!=="production")globalForDB.qalaraPool=pool;
let ready;
export function ensureSchema(){
 if(!process.env.DATABASE_URL)throw new Error("DATABASE_URL is not configured");
 if(!ready)ready=(async()=>{
 const c=await pool.connect();
 try{
  await c.query("CREATE TABLE IF NOT EXISTS app_users (email text PRIMARY KEY, role text NOT NULL CHECK(role IN ('admin','am')), active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now())");
  await c.query("CREATE TABLE IF NOT EXISTS buyers (buyer_id text PRIMARY KEY, organization_name text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())");
  await c.query("CREATE TABLE IF NOT EXISTS rfqs (id bigserial PRIMARY KEY, rfq_number text NOT NULL UNIQUE, buyer_id text NOT NULL REFERENCES buyers(buyer_id), rfq_type text NOT NULL, rfq_source text NOT NULL, status text NOT NULL DEFAULT 'OPEN', created_by text NOT NULL REFERENCES app_users(email), created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())");
  await c.query("CREATE TABLE IF NOT EXISTS orders (id bigserial PRIMARY KEY, order_number text NOT NULL UNIQUE, rfq_id bigint NOT NULL UNIQUE REFERENCES rfqs(id), created_by text NOT NULL REFERENCES app_users(email), created_at timestamptz NOT NULL DEFAULT now())");
  await c.query("CREATE TABLE IF NOT EXISTS id_counters (name text PRIMARY KEY, next_value bigint NOT NULL)");
  await c.query("CREATE TABLE IF NOT EXISTS audit_logs (id bigserial PRIMARY KEY, actor text NOT NULL, event text NOT NULL, entity_id text NOT NULL, created_at timestamptz NOT NULL DEFAULT now())");
  await c.query("INSERT INTO id_counters(name,next_value) VALUES ('rfq',$1),('order',$2) ON CONFLICT(name) DO NOTHING",[Number(process.env.RFQ_START||100000001)+1,Number(process.env.ORDER_START||10000001)+1]);
  if(process.env.ADMIN_EMAIL)await c.query("INSERT INTO app_users(email,role,active) VALUES($1,'admin',true) ON CONFLICT(email) DO NOTHING",[process.env.ADMIN_EMAIL.toLowerCase()]);
 }finally{c.release()}
 })().catch(e=>{ready=undefined;throw e});
 return ready;
}
export async function transaction(fn){
 await ensureSchema();
 const c=await pool.connect();
 try{await c.query("BEGIN");const v=await fn(c);await c.query("COMMIT");return v}
 catch(e){await c.query("ROLLBACK");throw e}finally{c.release()}
}
