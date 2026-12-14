console.log("ホーム画面スクリプト起動");

// 年度チェックボックス取得
const yearChecks = document.querySelectorAll(".year-check");
const yearStartButton = document.getElementById("startYearRandom");
const topicStartButton = document.getElementById("startTopicRandom");
const retryButton = document.getElementById("retryWrong");

// ログイン情報反映
const username = sessionStorage.getItem("username");


if(usernameDisplay && username){
 usernameDisplay.textContent = username;
}
// 連続ログイン日数表示
const dayCountDisplay = document.getElementById("dayCountDisplay");
const consecutiveLoginDays = sessionStorage.getItem("consecutiveLoginDays");

if(dayCountDisplay){
 dayCountDisplay.textContent =
  consecutiveLoginDays !== null
   ? ` ${consecutiveLoginDays}日目`
   : " 0日目";
}

// ①ランダム出題:選択した年度から出す
if(yearStartButton){
 yearStartButton.addEventListener("click",() => {

  //class=".year-check"のチェックを確実に取得
  const selected = Array.from(document.querySelectorAll(".year-check"))
   .filter(cb => cb.checked)
   .map(cb => cb.value);

  if(selected.length === 0){
   alert("出題する年度を1つ以上チェックしてください。");
   return;
  }

  // クエリとして渡す　→ Question.html?years=201601,201602
  const queryYears = selected.join(",");

  console.log("選択年度:",queryYears);

  window.location.href = `Question.html?years=${encodeURIComponent(queryYears)}`;
 });
}

// ②ランダム出題:選択した分野から出す
if(topicStartButton){
 topicStartButton.addEventListener("click",() => {

  //class=".topic-check"のチェックを確実に取得
  const selected = Array.from(document.querySelectorAll(".topic-check"))
   .filter(cb => cb.checked)
   .map(cb => cb.value);

  if(selected.length === 0){
   alert("出題する分野を1つ以上チェックしてください。");
   return;
  }

  // クエリとして渡す　→ Question.html?topics=001,002
  const queryTopics = selected.join(",");

  console.log("選択分野:",queryTopics);

  window.location.href = `Question.html?topics=${encodeURIComponent(queryTopics)}`;
 });
}


// ③間違えた問題のみ
const retryWrongButton = document.getElementById("retryWrong");
if(retryWrongButton){
 retryWrongButton.addEventListener("click",() => {
  window.location.href = "Question.html?retryWrong=1";
 });
}

// ④チェックした問題のみ
const retryCheckedButton = document.getElementById("retryChecked");
if(retryCheckedButton){
 retryCheckedButton.addEventListener("click",() => {
  window.location.href = "Question.html?retryChecked=1";
 });
}

// ⑤ログアウト
const logoutButton = document.getElementById("logoutButton");
if(logoutButton){
 logoutButton.addEventListener("click", async () => {
  const user_id = sessionStorage.getItem("userId");

  await fetch("/api/record-logout-time",{
   method: "POST",
   headers: {"Content-Type":"application/json"},
   body: JSON.stringify({ user_id: user_id })
  });

  sessionStorage.clear();
  window.location.href = "Login.html";
 });
}

// ⑥ログインユーザー表示
const usernameLabel = document.getElementById("usernameDisplay");
if(usernameLabel){
 const username = sessionStorage.getItem("username");
 usernameLabel.textContent = username ?? "(未ログイン)";
}

// 消す or 使わない
// const adminButton = document.getElementById("adminButton");

// これだけにする
const adminBtn = document.getElementById("adminBtn");

const isAdmin = sessionStorage.getItem("isAdmin") === "true";

if(adminBtn && isAdmin){
 adminBtn.style.display = "inline-block";
 adminBtn.onclick = () => {
  location.href = "/Admin-scores.html";
 };
}

// ⑦ログインチェック（最重要）
const user = sessionStorage.getItem("username");
if(!user){
 location.href = "Login.html";
}