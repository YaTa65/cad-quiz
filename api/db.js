import pg from "pg";

const{ Pool } = pg;

// サーバレスではClientではなくPoolを使う
const dbUrl = new URL(process.env.SUPABASE_DB_URL);
console.log("DB接続先:", dbUrl.hostname, "ポート:", dbUrl.port);

const pool = new Pool({
 connectionString: process.env.SUPABASE_DB_URL,
 ssl:{
  rejectUnauthorized: false,
 },
});

export async function query(sql,params = []){
 const client = await pool.connect();
 try{
  return await client.query(sql,params);
 }finally{
  client.release();
 }
}