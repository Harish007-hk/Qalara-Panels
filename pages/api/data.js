import {pool,ensureSchema,transaction} from "../../lib/db";
import {requireUser} from "../../lib/auth";
const TYPES=["BUSINESS_CREATED_CART","BUSINESS_CREATED_SHIPMENT","BUSINESS_CREATED_COLLECTION","BUSINESS_CREATED_PRODUCT","BUSINESS_CREATED_SELLER","BUSINESS_CREATED_QALARA"];
const SOURCE="BUSINESS_CREATED_EMAIL";
const clean=v=>typeof v==="string"?v.trim():"";
function fail(res,code,error){return res.status(code).json({error})}
export default async function handler(req,res){
 try{
 const user=await requireUser(req,res);
 if(!user)return fail(res,401,"Please sign in with an authorized Qalara Google account.");
 if(req.method==="GET"){
 const kind=req.query.kind;
 let result;
 if(kind==="rfqs") result=await pool.query("SELECT r.id,r.rfq_number,r.buyer_id,r.rfq_type,r.rfq_source,r.status,r.created_by,r.created_at,r.updated_at,b.organization_name,o.order_number FROM rfqs r JOIN buyers b ON b.buyer_id=r.buyer_id LEFT JOIN orders o ON o.rfq_id=r.id ORDER BY r.id DESC LIMIT 1000");
 else if(kind==="orders")result=await pool.query("SELECT o.order_number,o.created_by,o.created_at,r.rfq_number,r.buyer_id,b.organization_name FROM orders o JOIN rfqs r ON r.id=o.rfq_id JOIN buyers b ON b.buyer_id=r.buyer_id ORDER BY o.id DESC LIMIT 1000");
 else if(kind==="buyers")result=await pool.query("SELECT b.buyer_id,b.organization_name,b.created_at,COUNT(DISTINCT r.id)::int AS rfqs,COUNT(DISTINCT o.id)::int AS orders FROM buyers b LEFT JOIN rfqs r ON r.buyer_id=b.buyer_id LEFT JOIN orders o ON o.rfq_id=r.id GROUP BY b.buyer_id ORDER BY b.created_at DESC LIMIT 1000");
 else if(kind==="users" && user.role==="admin")result=await pool.query("SELECT email,role,active,created_at FROM app_users ORDER BY created_at DESC");
 else if(kind==="me")return res.json({data:user});
 else return fail(res,400,"Invalid list request");
 return res.json({data:result.rows});
 }
 if(req.method!=="POST")return fail(res,405,"Method not supported");
 const body=req.body||{};
 if(body.action==="raise_rfq"){
  const buyer=clean(body.buyer_id).toUpperCase(),type=clean(body.rfq_type);
  if(!/^[A-Z0-9_-]{2,64}$/.test(buyer)||!TYPES.includes(type)||body.rfq_source!==SOURCE)return fail(res,400,"Please enter a valid Buyer ID and select RFQ Type.");
  const v=await transaction(async c=>{
   await c.query("INSERT INTO buyers(buyer_id) VALUES($1) ON CONFLICT(buyer_id) DO NOTHING",[buyer]);
   const seq=await c.query("UPDATE id_counters SET next_value=next_value+1 WHERE name='rfq' RETURNING next_value-1 AS value");
   const rfqNumber="RFQ"+seq.rows[0].value;
   const q=await c.query("INSERT INTO rfqs(rfq_number,buyer_id,rfq_type,rfq_source,created_by) VALUES($1,$2,$3,$4,$5) RETURNING rfq_number",[rfqNumber,buyer,type,SOURCE,user.email]);
   await c.query("INSERT INTO audit_logs(actor,event,entity_id) VALUES($1,'RAISE_RFQ',$2)",[user.email,rfqNumber]);
   return q.rows[0];
  });return res.status(201).json({data:v});
 }
 if(body.action==="create_order"){
  const number=clean(body.rfq_number);
  const v=await transaction(async c=>{
   const q=await c.query("SELECT id FROM rfqs WHERE rfq_number=$1 FOR UPDATE",[number]);
   if(!q.rows.length)throw Object.assign(new Error("RFQ not found"),{status:404});
   const existing=await c.query("SELECT order_number FROM orders WHERE rfq_id=$1",[q.rows[0].id]);
   if(existing.rows.length)return {...existing.rows[0],existing:true};
   const seq=await c.query("UPDATE id_counters SET next_value=next_value+1 WHERE name='order' RETURNING next_value-1 AS value");
   const order="GB"+seq.rows[0].value;
   await c.query("INSERT INTO orders(order_number,rfq_id,created_by) VALUES($1,$2,$3)",[order,q.rows[0].id,user.email]);
   await c.query("INSERT INTO audit_logs(actor,event,entity_id) VALUES($1,'CREATE_ORDER',$2)",[user.email,order]);
   return {order_number:order,existing:false};
  });return res.json({data:v});
 }
 if(body.action==="edit_rfq"){
  const num=clean(body.rfq_number), buyer=clean(body.buyer_id).toUpperCase(),type=clean(body.rfq_type);
  if(!/^[A-Z0-9_-]{2,64}$/.test(buyer)||!TYPES.includes(type))return fail(res,400,"Invalid RFQ values");
  await transaction(async c=>{
   await c.query("INSERT INTO buyers(buyer_id) VALUES($1) ON CONFLICT DO NOTHING",[buyer]);
   const q=await c.query("UPDATE rfqs SET buyer_id=$1,rfq_type=$2,updated_at=now() WHERE rfq_number=$3 RETURNING rfq_number",[buyer,type,num]);
   if(!q.rows.length)throw Object.assign(new Error("RFQ not found"),{status:404});
   await c.query("INSERT INTO audit_logs(actor,event,entity_id) VALUES($1,'EDIT_RFQ',$2)",[user.email,num]);
  });return res.json({ok:true});
 }
 if(body.action==="save_buyer"){
  const buyer=clean(body.buyer_id).toUpperCase(),name=clean(body.organization_name);
  if(!/^[A-Z0-9_-]{2,64}$/.test(buyer)||name.length>250)return fail(res,400,"Invalid buyer information");
  await pool.query("INSERT INTO buyers(buyer_id,organization_name) VALUES($1,$2) ON CONFLICT(buyer_id) DO UPDATE SET organization_name=EXCLUDED.organization_name,updated_at=now()",[buyer,name]);
  await pool.query("INSERT INTO audit_logs(actor,event,entity_id) VALUES($1,'SAVE_BUYER',$2)",[user.email,buyer]);
  return res.json({ok:true});
 }
 if(body.action==="save_user"){
  if(user.role!=="admin")return fail(res,403,"Admin only");
  const email=clean(body.email).toLowerCase(),role=clean(body.role);
  if(!email.endsWith("@"+(process.env.GOOGLE_ALLOWED_DOMAIN||"qalara.com"))||!["admin","am"].includes(role))return fail(res,400,"Invalid company email or role");
  if(email===user.email && body.active===false)return fail(res,400,"You cannot deactivate your own account");
  await pool.query("INSERT INTO app_users(email,role,active) VALUES($1,$2,$3) ON CONFLICT(email) DO UPDATE SET role=EXCLUDED.role,active=EXCLUDED.active",[email,role,body.active!==false]);
  await pool.query("INSERT INTO audit_logs(actor,event,entity_id) VALUES($1,'SAVE_USER',$2)",[user.email,email]);
  return res.json({ok:true});
 }
 return fail(res,400,"Unknown operation");
 }catch(e){console.error("Qalara API error:",e.message);return fail(res,e.status||500,e.status?e.message:"Request failed. Check database or server configuration.");}
}
