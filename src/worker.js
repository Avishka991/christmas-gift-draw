const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Draw-Token"
};
const json = (data, status=200) => new Response(JSON.stringify(data), {status, headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
const fail = (message,status=400) => json({error:message},status);
const random = (n=24) => {
  const bytes = new Uint8Array(n); crypto.getRandomValues(bytes);
  return [...bytes].map(x=>x.toString(16).padStart(2,"0")).join("");
};
async function hash(text){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,"0")).join("");}
async function ownerAuth(req,env){
  const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
  if(!token)return false;
  const row=await env.DB.prepare("SELECT token_hash, expires_at FROM owner_sessions WHERE token_hash=?").bind(await hash(token)).first();
  return !!row && row.expires_at>Date.now();
}
function code(){return random(5).toUpperCase();}
async function handle(req,env){
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  const url=new URL(req.url),p=url.pathname;
  if(!p.startsWith("/api/"))return fail("Not found",404);
  let body={};if(["POST","PUT","PATCH"].includes(req.method)){try{body=await req.json()}catch{return fail("Invalid JSON body.");}}
  if(p==="/api/owner/login"&&req.method==="POST"){
    if(!env.OWNER_PASSWORD)return fail("OWNER_PASSWORD secret is not configured in the Worker.",503);
    if(typeof body.password!=="string"||body.password!==env.OWNER_PASSWORD)return fail("Incorrect owner password.",401);
    const token=random(32),expires=Date.now()+7*24*60*60*1000;
    await env.DB.prepare("INSERT INTO owner_sessions(token_hash,expires_at,created_at) VALUES(?,?,?)").bind(await hash(token),expires,Date.now()).run();
    return json({token});
  }
  if(p==="/api/owner/logout"&&req.method==="POST"){
    const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
    if(token)await env.DB.prepare("DELETE FROM owner_sessions WHERE token_hash=?").bind(await hash(token)).run();
    return json({ok:true});
  }
  const isOwner=await ownerAuth(req,env);
  if(p.startsWith("/api/owner/")&&!isOwner)return fail("Please sign in again.",401);
  if(p==="/api/owner/data"&&req.method==="GET"){
    const wishlist=await env.DB.prepare("SELECT id,name,invite_code,created_at FROM wishlists ORDER BY created_at DESC LIMIT 1").first();
    return json({wishlist});
  }
  if(p==="/api/owner/wishlist"&&req.method==="POST"){
    const name=String(body.name||"").trim().slice(0,100);if(!name)return fail("Wishlist name is required.");
    const existing=await env.DB.prepare("SELECT id FROM wishlists ORDER BY created_at DESC LIMIT 1").first();
    if(existing){await env.DB.prepare("UPDATE wishlists SET name=? WHERE id=?").bind(name,existing.id).run();return json({ok:true});}
    let invite=code();for(let i=0;i<5;i++){const exists=await env.DB.prepare("SELECT id FROM wishlists WHERE invite_code=?").bind(invite).first();if(!exists)break;invite=code();}
    await env.DB.prepare("INSERT INTO wishlists(id,name,invite_code,created_at) VALUES(?,?,?,?)").bind(random(16),name,invite,Date.now()).run();
    return json({ok:true});
  }
  if(p==="/api/owner/regenerate-code"&&req.method==="POST"){
    const w=await env.DB.prepare("SELECT id FROM wishlists ORDER BY created_at DESC LIMIT 1").first();if(!w)return fail("Create a wishlist first.");
    let invite=code();await env.DB.prepare("UPDATE wishlists SET invite_code=? WHERE id=?").bind(invite,w.id).run();return json({ok:true});
  }
  if(p==="/api/owner/gifts"&&req.method==="GET"){
    const w=await env.DB.prepare("SELECT id FROM wishlists ORDER BY created_at DESC LIMIT 1").first();if(!w)return json({gifts:[]});
    const {results}=await env.DB.prepare("SELECT id,name,price,product_url,reserved,reserved_at FROM gifts WHERE wishlist_id=? ORDER BY created_at").bind(w.id).all();
    return json({gifts:results});
  }
  if(p==="/api/owner/gifts"&&req.method==="POST"){
    const w=await env.DB.prepare("SELECT id FROM wishlists ORDER BY created_at DESC LIMIT 1").first();if(!w)return fail("Create a wishlist first.");
    const name=String(body.name||"").trim().slice(0,180),price=Number(body.price),link=body.product_url?String(body.product_url).trim():null;
    if(!name||!Number.isFinite(price)||price<0)return fail("Enter a gift name and a valid non-negative price.");
    if(link){try{const u=new URL(link);if(!["http:","https:"].includes(u.protocol))throw 0}catch{return fail("Product URL must start with http:// or https://.");}}
    await env.DB.prepare("INSERT INTO gifts(id,wishlist_id,name,price,product_url,reserved,created_at) VALUES(?,?,?,?,?,0,?)").bind(random(16),w.id,name,price,link,Date.now()).run();
    return json({ok:true});
  }
  if(p.startsWith("/api/owner/gifts/")&&req.method==="DELETE"){
    const id=p.split("/").pop();const result=await env.DB.prepare("DELETE FROM gifts WHERE id=? AND reserved=0").bind(id).run();
    if(!result.meta.changes)return fail("Gift not found or already reserved.",409);return json({ok:true});
  }
  if(p==="/api/owner/draws"&&req.method==="GET"){
    const w=await env.DB.prepare("SELECT id FROM wishlists ORDER BY created_at DESC LIMIT 1").first();if(!w)return json({draws:[]});
    const {results}=await env.DB.prepare("SELECT g.name,g.price,g.reserved_at FROM gifts g WHERE g.wishlist_id=? AND g.reserved=1 ORDER BY g.reserved_at").bind(w.id).all();
    return json({draws:results});
  }
  if(p==="/api/public/wishlist"&&req.method==="GET"){
    const c=(url.searchParams.get("code")||"").trim().toUpperCase();
    const w=await env.DB.prepare("SELECT id,name,invite_code FROM wishlists WHERE invite_code=?").bind(c).first();if(!w)return fail("Wishlist not found. Check the access code.",404);
    const count=await env.DB.prepare("SELECT COUNT(*) AS n FROM gifts WHERE wishlist_id=? AND reserved=0").bind(w.id).first();
    return json({wishlist:{name:w.name},available_count:count.n});
  }
  if(p==="/api/public/start-draw"&&req.method==="POST"){
    const c=String(body.code||"").trim().toUpperCase(),budget=Number(body.budget);
    if(!c||!Number.isFinite(budget)||budget<=0)return fail("Enter a valid access code and budget.");
    const w=await env.DB.prepare("SELECT id FROM wishlists WHERE invite_code=?").bind(c).first();if(!w)return fail("Wishlist not found. Check the access code.",404);
    const token=random(32),id=random(16),now=Date.now();
    await env.DB.prepare("INSERT INTO draw_sessions(id,token_hash,wishlist_id,budget,created_at) VALUES(?,?,?,?,?)").bind(id,await hash(token),w.id,budget,now).run();
    return json({draw_token:token});
  }
  if(p.startsWith("/api/public/")){
    const token=req.headers.get("X-Draw-Token");if(!token)return fail("Draw session missing. Start a new draw.",401);
    const session=await env.DB.prepare("SELECT id,wishlist_id,budget FROM draw_sessions WHERE token_hash=?").bind(await hash(token)).first();
    if(!session)return fail("Draw session expired. Start a new draw.",401);
    if(p==="/api/public/draw-state"&&req.method==="GET"){
      const spent=await env.DB.prepare("SELECT COALESCE(SUM(g.price),0) AS total FROM session_gifts sg JOIN gifts g ON g.id=sg.gift_id WHERE sg.session_id=?").bind(session.id).first();
      const remaining=Math.max(0,session.budget-spent.total);
      const {results:available}=await env.DB.prepare("SELECT id,name,price,product_url FROM gifts WHERE wishlist_id=? AND reserved=0 AND price<=? ORDER BY created_at").bind(session.wishlist_id,remaining).all();
      const {results:selected}=await env.DB.prepare("SELECT g.id,g.name,g.price,g.product_url FROM session_gifts sg JOIN gifts g ON g.id=sg.gift_id WHERE sg.session_id=? ORDER BY sg.created_at").bind(session.id).all();
      return json({available,selected,budget:session.budget,spent:spent.total});
    }
    if(p==="/api/public/draw"&&req.method==="POST"){
      const spent=await env.DB.prepare("SELECT COALESCE(SUM(g.price),0) AS total FROM session_gifts sg JOIN gifts g ON g.id=sg.gift_id WHERE sg.session_id=?").bind(session.id).first();
      const remaining=Math.max(0,session.budget-spent.total);if(remaining<=0)return fail("Your budget has been used.");
      const reservationKey=random(20),now=Date.now();
      const update=env.DB.prepare(`UPDATE gifts SET reserved=1,reserved_by=?,reserved_at=?,reservation_key=? WHERE id=(SELECT id FROM gifts WHERE wishlist_id=? AND reserved=0 AND price<=? ORDER BY RANDOM() LIMIT 1) AND reserved=0 RETURNING id,name,price,product_url`).bind(session.id,now,reservationKey,session.wishlist_id,remaining);
      const insert=env.DB.prepare("INSERT OR IGNORE INTO session_gifts(session_id,gift_id,created_at) SELECT ?,id,? FROM gifts WHERE reservation_key=?").bind(session.id,now,reservationKey);
      const results=await env.DB.batch([update,insert]);
      const gift=results[0]?.results?.[0]||null;
      if(!gift)return fail("No available gifts fit your remaining budget.",409);
      return json({gift});
    }
  }
  return fail("Not found",404);
}
export default {fetch:handle};