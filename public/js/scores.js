// 年度 → 表示名
function formatYearJP(y){
 if(y == null) return "年度不明";
 const s = String(y);

 if(s === "0") return "総合年度";
 const year = s.slice(0,4);

 if(s.endsWith("01"))return `${year}前期`;
 if(s.endsWith("02"))return `${year}後期`;
 return s;
}

// 分野 → 表示名
function formatTopicJP(t){
 if(t == null) return "分野不明";
 const s = String(t);

 if(s === "0") return "総合分野";

 const topics = {
  1: "3次元CADの概念",
  2: "3次元CADの機能と実用的モデリング手法",
  3: "3次元CADデータの管理と周辺知識",
  4: "3次元CADデータの活用"
 };
 return topics[Number(s)] || "分野不明";
}

// APIから履歴取得
async function loadScores() {
 const userId = sessionStorage.getItem("userId");

 if (!userId) {
  console.error("userId が取得できません（未ログインの可能性）");
  return [];
 }

const res = await fetch(`/api/get-scores?user_id=${userId}`);

 if (!res.ok) {
  console.error("get-scores API エラー", res.status);
  return [];
 }

 const data = await res.json();
 return data.scores || [];
}

// タブ切り替え
function setupTabs() {
 const btns = document.querySelectorAll(".tab-buttons button");
 const tabs = document.querySelectorAll(".tab-content");

 btns.forEach((btn) => {
  btn.addEventListener("click", async () => {
   const tab = btn.getAttribute("data-tab");

   tabs.forEach((c) => c.classList.remove("active"));
   document.getElementById(tab).classList.add("active");

   // ★ 難問分析タブが押されたらAPIから取得
   if (tab === "tab4") {
    await loadDifficultQuestions();
   }
  });
 });
}

// 年度フィルター初期化
function setupYearFilter(scores) {
 const select = document.getElementById("yearFilter");

 const years = Array.from(
  new Set(
   scores
    .map((s) => s.year_id)
    .filter((y) => y !=null && Number(y) !== 0)
  )
 ).sort();

 select.innerHTML = `<option value="all">すべて</option>`;
 years.forEach((y) => {
  select.innerHTML += `<option value="${y}">${formatYearJP(y)}</option>`;
 });

 return select;
}

// 分野フィルター初期化
function setupTopicFilter(scores) {
 const select = document.getElementById("topicFilter");

 const topics = Array.from(
  new Set(
   scores
    .map((s) => s.topic_id)
    .filter((t) => t != null)
  )
 ).sort((a, b) => Number(a) - Number(b));

 select.innerHTML = `<option value="all">すべて</option>`;

 topics.forEach((t) => {
  select.innerHTML +=
   `<option value="${t}">${formatTopicJP(t)}</option>`;
 });

 return select;
}

// グラフ描画
let lineChart, pieChart, topicChart, hardChart;

function updateCharts(scores) {
 const ctx1 = document.getElementById("lineChart");
 const ctx2 = document.getElementById("pieChart");
 const ctx3 = document.getElementById("topicChart");

 // 既存グラフを破棄
 if (lineChart) lineChart.destroy();
 if (pieChart) pieChart.destroy();
 if (topicChart) topicChart.destroy();

 // 折れ線：スコア推移
 lineChart = new Chart(ctx1, {
  type: "line",
  data: {
   labels: scores.map((s) => {
    if (s.year_id != null) {
     return formatYearJP(s.year_id);
    } else if (s.topic_id != null) {
     return formatTopicJP(s.topic_id);
    } else {
     return "種別不明";
    }
   }),
   datasets: [
    {
     label: "得点",
     data: scores.map((s) => s.score),
     borderWidth: 2,
    },
   ],
  },
 });

 // 円：合格率
 const passed = scores.filter((s) => s.pass).length;
 const failed = scores.length - passed;

 pieChart = new Chart(ctx2, {
  type: "pie",
  data: {
   labels: ["合格", "不合格"],
   datasets: [
    {
     data: [passed, failed],
    },
   ],
  },
 });

 // 集計用関数
 const sum = (arr) => arr.reduce((a, b) => a + b, 0);
 // 棒：学習分野別正答数
 const topic1 = sum(scores.map((s) => s.correct_topic1 || 0));
 const topic2 = sum(scores.map((s) => s.correct_topic2 || 0));
 const topic3 = sum(scores.map((s) => s.correct_topic3 || 0));
 const topic4 = sum(scores.map((s) => s.correct_topic4 || 0));

 topicChart = new Chart(ctx3, {
  type: "bar",
  data: {
   labels: [
    "3次元CADの概念",
    "3次元CADの機能と実用的モデリング手法",
    "3次元CADデータの管理と周辺知識",
    "3次元CADデータの活用"
   ],
   datasets: [
    {
     label: "正答数",
     data: [topic1, topic2, topic3, topic4],
    },
   ],
  },
 });
}

// 履歴リスト更新
function updateScoreList(scores) {
 const box = document.getElementById("scoreList");
 box.innerHTML = "";

 scores.forEach((s) => {
 console.log("スコア履歴データ:", s);
  let title;

  if(s.year_id != null){
   title = formatYearJP(s.year_id);
  } else if (s.topic_id != null) {
   title = formatTopicJP(s.topic_id);
  } else {
   title = "種別不明";
  }

  box.innerHTML += `
   <div class="score-item">
    <strong>${title}</strong><br>
    得点: ${s.score}/${s.total}（${Number(s.percent).toFixed(1)}%）<br>
    合否: ${s.pass ? "合格" : "不合格"}
   </div>
  `;
 });
}

// メイン処理
window.addEventListener("DOMContentLoaded", async () => {
 const allScores = await loadScores();

 const yearfilter = setupYearFilter(allScores);
 const topicfilter = setupTopicFilter(allScores);
 setupTabs();

 function applyFilter() {
  const year = yearfilter.value;
  const topic = topicfilter.value;

  const filtered = allScores.filter((s) => {
   const matchYear =
    year === "all" || String(s.year_id) === year;
   const matchTopic =
    topic === "all" || String(s.topic_id) === topic;

   return matchYear && matchTopic;
  });

  updateScoreList(filtered);
  updateCharts(filtered);
 }

 yearfilter.addEventListener("change", applyFilter);
 topicfilter.addEventListener("change", applyFilter);

 applyFilter(); // 初期表示
});

// 難問分析(Top10)
async function loadDifficultQuestions() {
 try{
  const res = await fetch("/api/difficult-questions");

  // API通信エラー確認
  if(!res.ok){
   throw new Error(`APIエラー: ${res.status}`);
  }
  const data = await res.json();
  const questions = data.questions;
  console.log("難問分析データ:" ,questions);

  // データがない場合
  if (!questions || questions.length === 0) {
   console.warn("難問データがありません");
   return;
  }

  // 年度・問題番号を表示
  const labels = questions.map(
   q => `${formatYearJP(q.year_id)} Q${q.question_number}`
  );

  // 正答率をパーセントに変換
  const correctRates = questions.map(
   q => Number(q.correct_rate) * 100
  );
  console.log("正答率の元データ:", questions.map(q => q.correct_rate));
  console.log("グラフに渡す正答率:", correctRates);

  const ctx = document.getElementById("hardChart");
  if(!ctx){
   console.error("hardChartが見つかりません");
   return;
  }

  // 既存グラフがあれば破棄
  if (window.hardChartInstance) {
   window.hardChartInstance.destroy();
  }

  // グラフ描画
  window.hardChartInstance = new Chart(ctx, {
   type: "bar",
   data: {
    labels,
    datasets: [{
     label: "正答率（％）",
     data: correctRates
    }]
   },
   options: {
    indexAxis: "y",
    scales: {
     x: {
      min: 0,
      max: 100,
      title: {
       display: true,
       text: "正答率（％）"
      }
     }
    }
   }
  });
 }catch(err){
  console.error("難問分析の取得に失敗しました:", err);
 }
}