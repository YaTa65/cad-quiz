export const config = {
 runtime: "nodejs",
};

import { query } from "./db.js";
import { send,parseJsonBody } from "./utils.js";
import { supabase } from "./supabase.js";

export default async function handler(req,res){
 const method = req.method;
 const url = new URL(req.url,`http://${req.headers.host}`);
 const pathname = url.pathname;

 // スコア保存
 if (pathname === "/api/save-score" && method === "POST") {
  let body;
  try {
   body = await parseJsonBody(req);
  } catch {
   return send(res, 400, { error: "Invalid JSON" });
  }

  try {
   await query(
    `
    INSERT INTO scores
    (user_id, year_id,topic_id, score, total, percent,
     correct_cat1, total_cat1,
     correct_cat2, total_cat2,
     correct_cat3, total_cat3,
     correct_cat4, total_cat4,
     pass)
    VALUES
    ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
    `,
    [
     body.user_id,
     body.year_id,
     body.topic_id,
     body.score,
     body.total,
     body.percent,
     0, 15,   // cat1
     0, 15,   // cat2
     0, 15,   // cat3
     0, 15,   // cat4
     body.pass,
    ]
   );


   return send(res, 200, { message: "Score saved" });
  } catch (e) {
   console.error("save-score error:", e);
   return send(res, 500, { error: "failed to save score" });
  }
 }

// 結果送信(scores + answers)
if (pathname === "/api/submit-result" && method === "POST") {
 let body;
 try {
  body = await parseJsonBody(req);
 } catch {
  return send(res, 400, { error: "Invalid JSON" });
 }

 try {
  const {
   user_id,
   year_id,
   topic_id,
   score,
   total,
   percent,
   pass,
   category_stats,
   topic_stats,
   answers
  } = body;
  console.log("スコア保存時のID:", {
   year_id,
   topic_id
  });

  if (!Array.isArray(answers)) {
   throw new Error("answers is not array");
  }

    // ① scores 保存（Supabase対応）
    const cat1 = category_stats?.["1"] || { correct: 0, total: 0 };
    const cat2 = category_stats?.["2"] || { correct: 0, total: 0 };
    const cat3 = category_stats?.["3"] || { correct: 0, total: 0 };
    const cat4 = category_stats?.["4"] || { correct: 0, total: 0 };

    const topic1 = topic_stats?.["1"] || { correct: 0, total: 0 };
    const topic2 = topic_stats?.["2"] || { correct: 0, total: 0 };
    const topic3 = topic_stats?.["3"] || { correct: 0, total: 0 };
    const topic4 = topic_stats?.["4"] || { correct: 0, total: 0 };

    const { error: scoreError } = await supabase
     .from("scores")
     .insert({
      user_id,
      year_id,
      topic_id,
      score,
      total,
      percent,

      // 試験カテゴリー別成績
      correct_year1: cat1.correct,
      total_year1: cat1.total,

      correct_year2: cat2.correct,
      total_year2: cat2.total,

      correct_year3: cat3.correct,
      total_year3: cat3.total,

      correct_year4: cat4.correct,
      total_year4: cat4.total,

      // 学習分野別成績
      correct_topic1: topic1.correct,
      total_topic1: topic1.total,

      correct_topic2: topic2.correct,
      total_topic2: topic2.total,

      correct_topic3: topic3.correct,
      total_topic3: topic3.total,

      correct_topic4: topic4.correct,
      total_topic4: topic4.total,

      pass
     });

    if (scoreError) {
     throw scoreError;
    }


  // ② answers 保存（Supabase対応）
  if (answers.length > 0) {
   const answerRows = answers.map(a => ({
    user_id,
    year_id: a.year_id ?? year_id,
    topic_id: a.topic_id,
    question_number: a.question_number,
    category: a.category,
    is_correct: a.is_correct
   }));

   const { error: answersError } = await supabase
    .from("answers")
    .insert(answerRows);

   if (answersError) {
    throw answersError;
   }
  }

  return send(res, 200, { success: true });

 } catch (e) {
  console.error("submit-result error:", e);
  return send(res, 500, {
   error: "failed to submit result",
   detail: e.message
  });
 }
}

 // スコア取得
 if (pathname === "/api/get-scores" && method === "GET") {
  const userId = url.searchParams.get("user_id");

  if (!userId) {
   return send(res, 400, { error: "user_id required" });
  }

  try {
   const { data, error } = await supabase
    .from("scores")
    .select(`
     id, user_id, year_id, topic_id, score, total, percent,
     correct_year1, total_year1,
     correct_year2, total_year2,
     correct_year3, total_year3,
     correct_year4, total_year4,

     correct_topic1, total_topic1,
     correct_topic2, total_topic2,
     correct_topic3, total_topic3,
     correct_topic4, total_topic4,
     pass, created_at
    `)
    .eq("user_id", Number(userId))
    .order("created_at", { ascending: false });

   if (error) throw error;

   return send(res, 200, { scores: data });
  } catch (e) {
   console.error("get-scores error:", e);
   return send(res, 500, { error: "failed to get scores", detail: e.message, code: e.code });
  }
 }

// 難問分析(Supabase RPC方式)
if (pathname === "/api/difficult-questions" && method === "GET") {
 try {
  const { data,error } = await supabase
   .rpc("get_difficult_questions");

  if(error)throw error;

  return send(res, 200,{ questions: data});

 
 } catch (e) {
  console.error("difficult-questions error:", e);
  return send(res, 500, { error: "failed to get difficult questions", detail: e.message });
 }
}

// ログイン
if (pathname === "/api/login" && method === "POST") {
 let body;

 try {
  body = await parseJsonBody(req);
 } catch {
  return send(res, 400, { error: "Invalid JSON" });
 }

 const { username, password } = body;

 if (!username || !password) {
  return send(res, 400, {
   error: "username and password required"
  });
 }

 try {
  // Supabase HTTPS方式でユーザーを取得
  const { data, error } = await supabase
   .from("users")
   .select("id, username, password, is_admin")
   .eq("username", username)
   .maybeSingle();

  if (error) throw error;

  if (!data) {
   return send(res, 401, { error: "login failed" });
  }

  const { verifyPassword } = await import("./utils.js");

  if (!verifyPassword(password, data.password)) {
   return send(res, 401, { error: "login failed" });
  } 

  // ログイン成功時刻をHTTPS方式で記録
  const{ error: insertError } = await supabase
   .from("login_times")
   .insert({
    user_id: data.id,
    username: data.username,
    login_time: new Date().toISOString()
   });
  if(insertError) throw insertError;

  // ログイン履歴をHTTPS方式で取得
  const { data: loginRecords, error: historyError } = await supabase
   .from("login_times")
   .select("login_time")
   .eq("user_id", data.id)
   .order("login_time", { ascending: false });
  if (historyError) throw historyError;

  // 午前4時を基準にしたログイン日を計算
  const loginDates = [
   ...new Set(
    loginRecords.map(row =>
     new Date(
      new Date(row.login_time).getTime() - 4 * 60 * 60 * 1000
     ).toISOString().slice(0,10)
    )
   )
  ];

  // 連続ログイン日数を計算
  let consecutiveLoginDays = 0;
  let previousDate = null;

  for (const date of loginDates) {
   const currentDate = Date.parse(
    date + "T00:00:00Z"
   );

   if (previousDate === null) {
    consecutiveLoginDays = 1;
    previousDate = currentDate;
    continue;
   }

   if (previousDate - currentDate === 86400000) {
    consecutiveLoginDays++;
    previousDate = currentDate;
   } else {
    break;
   }
  }

  return send(res, 200, {
   userId: data.id,
   username: data.username,
   isAdmin: data.is_admin,
   consecutiveLoginDays
  });

 } catch (e) {
  console.error("login error:", e);

  return send(res, 500, {
   error: "login failed",
   detail: e.message
  });
 }
}

// 管理者：ユーザー一覧
if(pathname === "/api/get-users" && method === "GET") {
 try {
  const { data, error } = await supabase
   .from("users")
   .select("id, username")
   .order("id",{ ascending: true });

  if(error)throw error;

  return send(res, 200, data);

 } catch (err) {
  console.error("get-users error:", err);
  return send(res, 500, { error: "get-users failed", detail: err.message });
 }
}

// 管理者：全スコア
if(pathname === "/api/get-all-scores" && method === "GET") {
 try {
  const { data, error } = await supabase
   .from("scores")
   .select(`
    *,
    users(
     username
    )
   `)
   .order("created_at",{ ascending: false });

  if(error)throw error;

  const rows = data.map(s => ({
   ...s,
   username: s.users?.username ?? null
  }));

  return send(res, 200, rows);

 } catch (err) {
  console.error("get-all-scores error:", err);
  return send(res, 500, { error: "get-all-scores failed", detail: err.message });
 }
}

// ログアウト時刻を記録
if (pathname === "/api/record-logout-time" && method === "POST") {
 let body;

 try {
  body = await parseJsonBody(req);
 } catch {
  return send(res, 400, { error: "Invalid JSON" });
 }

 const { user_id } = body;

 if (!user_id) {
  return send(res, 400, { error: "user_id required" });
 }

 try {
  // 対象ユーザーの未ログアウト記録を取得
  const { data: loginRecord, error: findError } = await supabase
   .from("login_times")
   .select("id")
   .eq("user_id", Number(user_id))
   .is("logout_time", null)
   .order("login_time", { ascending: false })
   .limit(1)
   .maybeSingle();

  if (findError) throw findError;

  if (!loginRecord) {
   return send(res, 404, { error: "active login record not found" });
  }

  // ログアウト時刻を更新
  const { error: updateError } = await supabase
   .from("login_times")
   .update({ logout_time: new Date().toISOString() })
   .eq("id", loginRecord.id);

  if (updateError) throw updateError;

  return send(res, 200, { success: true });

 } catch (err) {
  console.error("record-logout-time error:", err);
  return send(res, 500, {
   error: "record-logout-time failed",
   detail: err.message
  });
 }
}

// 管理者：全ユーザーのスコア統計
if (pathname === "/api/get-all-user-stats" && method === "GET") {
 try {
  const { data, error } = await supabase
   .from("scores")
   .select("user_id, score, total");

  if(error) throw error;

  const statsMap = {};

  data.forEach((s) => {
   if(!statsMap[s.user_id]){
    statsMap[s.user_id] = {
     user_id: s.user_id,
     totalRate: 0,
     maxRate: 0,
     count: 0
    };
   }

   const rate = s.total > 0
    ? (s.score / s.total) * 100
    : 0;

   statsMap[s.user_id].totalRate += rate;
   statsMap[s.user_id].maxRate = Math.max(
    statsMap[s.user_id].maxRate,
    rate
   );
   statsMap[s.user_id].count++;
  });

  const userIds = Object.keys(statsMap);

  const { data: users, error: usersError } = await supabase
   .from("users")
   .select("id, username");

  if(usersError) throw usersError;

  const result = userIds.map((id) => {
   const stat = statsMap[id];
   const user = users.find((u) => String(u.id) === String(id));

   return {
    username: user?.username || "不明",
    avg_score: stat.totalRate / stat.count,
    max_score: stat.maxRate,
    play_count: stat.count
   };
  });

  return send(res, 200, result);

 } catch(err) {
  console.error("get-all-user-stats error:", err);
  return send(res, 500, {
   error: "get-all-user-stats failed",
   detail: err.message
  });
 }
}

// 管理者：利用者履歴履歴
if (pathname === "/api/get-login-times" && method === "GET") {
 try {
  const { data, error } = await supabase
   .from("login_times")
   .select("username, login_time, logout_time")
   .order("login_time",{ ascending: false });
  if(error) throw error;

  return send(res, 200, data);
 } catch (err) {
  console.error("get-login-times error:", err);
  return send(res, 500, { error: "get-login-times failed", detail: err.message});
 }
}

// ユーザー登録（管理者用）
if (pathname === "/api/register" && method === "POST") {
 let body;
 try {
  body = await parseJsonBody(req);
 } catch {
  return send(res, 400, { error: "Invalid JSON" });
 }

 const { username, password } = body;

 if (!username || !password) {
  return send(res, 400, { error: "username and password required" });
 }

 try {
  // パスワードをSHA256でハッシュ
  const crypto = await import("crypto");
  const hashed = crypto.createHash("sha256").update(password).digest("hex");

  // Supabase HTTPS方式でユーザー登録
  const{ data, error } = await supabase
   .from("users")
    .insert({
     username,
     password: hashed,
     active: true,
     is_admin: false
    })
    .select("id")
    .single();

   if (error) throw error;
   return send(res, 200, { message: "user created", userId: data.id });
  } catch (e) {
   console.error("register error:", e);

   return send(res, 500, {
    error: "register failed",
    detail: e.message,
    code: e.code
   });
  }
 }

 // 問題取得（Supabase HTTPS方式）
 if (pathname === "/api/get-questions" && method === "GET") {
  const year = url.searchParams.get("year");
  const topic = url.searchParams.get("topic");

  if (!year && !topic) {
   return send(res, 400, { error: "year or topic required" });
  }

  try {
   let query = supabase
    .from("questions")
    .select(`
     id,
     year_id,
     topic_id,
     question_number,
     group_id,
     category,
     shuffle_allowed,
     question_text,
     choice1, choice2, choice3,
     choice4, choice5, choice6,
     choice7, choice8, choice9,
     correct_choice,
     explanation,
     image_path
    `)
    if(year){
     query = query.eq("year_id", Number(year));
    }

    if(topic){
     query = query.eq("topic_id", Number(topic));
    }

    const{ data, error } = await query
     .order("question_number", { ascending: true });

    if(error)throw error;

    return send(res, 200, { questions: data });

   } catch (e) {
    console.error("get-questions error:", e);
    return send(res, 500, {
     error: "failed to get questions",
     detail: e.message
   });
  }
 }

 // Supabase HTTPS接続テスト
 if (pathname === "/api/test-supabase" && method === "GET") {
   try {
     const { error } = await supabase
       .from("users")
       .select("id")
       .limit(1);

     if (error) throw error;

     return send(res, 200, {
       success: true,
       message: "Supabase HTTPS接続成功！"
     });
   } catch (e) {
     console.error("Supabase test error:", e);
     return send(res, 500, {
       success: false,
       message: "Supabase接続失敗",
       detail: e.message
     });
   }
 }
 return send(res, 404, { error: "NOT_FOUND" });
}


