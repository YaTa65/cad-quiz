// public/js/quiz-core.js
import {startTimer,stopTimer} from "./setTimer.js";

let currentQuestions = [];
let userAnswers = [];
let currentYearId = null;
let currentTopicId = null;
let isRetryWrongMode = false;
let isRetryCheckedMode = false;

let pendingCheckedQuestions = [];

// 大問ごとの範囲
const BIG_QUESTION_RANGES = [
 {id: 1, from: 1, to: 16, label: "二択問題"},
 {id: 2, from: 17, to: 20, label: "三択問題"},
 {id: 3, from: 21, to: 24, label: "三択問題：画像読み取り"},
 {id: 4, from: 25, to: 32, label: "三択問題"},
 {id: 5, from: 33, to: 48, label: "四択問題"},
 {id: 6, from: 49, to: 51, label: "多肢選択問題"},
 {id: 7, from: 52, to: 54, label: "多肢選択問題"},
 {id: 8, from: 55, to: 57, label: "多肢選択問題"},
 {id: 9, from: 58, to: 60, label: "多肢選択問題"},
];

// 大問3/6～9 は年度・分野ミックス禁止（同じ年度からまとめて出題）
const FIXED_YEAR_BIG_IDS = new Set([3,6,7,8,9]);
const FIXED_TOPIC_BIG_IDS = new Set([3,6,7,8,9]);

// 選択肢数
function getChoiceCount(n){
 n = Number(n);
 if(n <= 16) return 2;
 if(n <= 20) return 3;
 if(n <= 24) return 3;
 if(n <= 32) return 3;
 if(n <= 48) return 4;
 return 9;
}

// 長文判定
function isReadingQuestionNumber(n){
 n = Number(n);
 return n >= 49 && n <= 60;
}

function getReadingRoot(n){
 n = Number(n);
 if(n <= 51) return 49;
 if(n <= 54) return 52;
 if(n <= 57) return 55;
 return 58;
}

// 年度表示（201601 → 2016前期など）
function formatYearJP(yearId){
 if(!yearId) return "";
 const s = String(yearId);
 if(s.length < 4) return s;

 const year = s.slice(0,4);
 let term = "";

 if(s.endsWith("01")) term = "前期";
 else if(s.endsWith("02")) term = "後期";

 return term ? `${year}${term}` : year;
}

// 分野表示（1 → 1.3次元CADの概念など）
function formatTopicJP(topicId){
 if(!topicId) return "";
 const s = String(topicId);
 let term = "";

 if(s === "1") term = "3次元CADの概念";
 else if(s === "2") term = "3次元CADの機能と実用的モデリング手法";
 else if(s === "3") term = "3次元CADデータの管理と周辺知識";
 else if(s === "4") term = "3次元CADデータの活用";

 return term || "分野不明";
}

// HTMLに表示するテキスト整形
function makeQuestionDisplayText(q){
 const n = Number(q.question_number);

 if(!isReadingQuestionNumber(n)){
  return(q.rawText || "").replace(/\n/g,"<br>");
 }

 const root = q.readingRoot ?? getReadingRoot(n);
 if(n === root)return ` (${n})に適する語句を選べ`;
 return `問${root}の(${n})に適する語句を選べ`;
}

// 大問3の画像
function getImageForQuestion(row) {
 const n = Number(row.question_number);
 if (!(n >= 21 && n <= 24)) return null;

 let img = row.image_path ?? row.image ?? null;
 if (!img) return null;
 return `/images/${img}`;
}

// DB → 内部形式へ変換
function mapRowToQuestion(row) {
 const n = Number(row.question_number);
 const choiceCount = getChoiceCount(n);

 const choices = [
  row.choice1, row.choice2, row.choice3, row.choice4,
  row.choice5, row.choice6, row.choice7, row.choice8, row.choice9,
 ]
  .slice(0, choiceCount)
  .map((c) => c ?? "");

 let correct = Number(row.correct_choice) || 1;
 if (correct < 1 || correct > choiceCount) correct = 1;

 const readingRoot = isReadingQuestionNumber(n)
  ? getReadingRoot(n)
  : null;

 return {
  id: row.id,
  year_id: row.year_id,
  topic_id: row.topic_id,
  question_number: n,
  category: row.category,
  rawText: row.question_text || "",
  readingRoot,
  readingPassage:
   readingRoot && n === readingRoot ? row.question_text : null,
  choices,
  correctIndex: correct - 1,
  explanation: row.explanation ?? "",
  image: getImageForQuestion(row),
 };
}

// 同じ長文グループの3問すべてに長文を設定
function attachReadingPassages(questions) {
 const passageMap = new Map();

 // 各グループの先頭問題から長文を取得
 questions.forEach(q => {
  if (
   isReadingQuestionNumber(q.question_number) &&
   Number(q.question_number) === q.readingRoot
  ) {
   passageMap.set(
    `${q.year_id}-${q.readingRoot}`,
    q.rawText
   );
  }
 });

 // 同じグループの全問題に長文を設定
 return questions.map(q => {
  if (!isReadingQuestionNumber(q.question_number)) {
   return q;
  }

  const root = q.readingRoot ?? getReadingRoot(q.question_number);
  const passage = passageMap.get(`${q.year_id}-${root}`);

  return {
   ...q,
   readingRoot: root,
   readingPassage: passage ?? q.readingPassage ?? null
  };
 });
}

// 保存済み問題に不足している長文を補完
async function restoreReadingPassages(questions) {
 const missing = questions.filter(q =>
  isReadingQuestionNumber(q.question_number) &&
  !q.readingPassage
 );

 if (!missing.length) return questions;

 const years = [
  ...new Set(missing.map(q => q.year_id).filter(y => y != null))
 ];

 const fullQuestions = await Promise.all(
  years.map(year => loadQuestionsByYear(year))
 );

 const passageMap = new Map();

 fullQuestions.flat().forEach(q => {
  if (q.readingPassage) {
   passageMap.set(
    `${q.year_id}-${q.readingRoot}`,
    q.readingPassage
   );
  }
 });

 return questions.map(q => {
  if (!isReadingQuestionNumber(q.question_number)) {
   return q;
  }

  const root = q.readingRoot ?? getReadingRoot(q.question_number);

  return {
   ...q,
   readingRoot: root,
   readingPassage:
    q.readingPassage ??
    passageMap.get(`${q.year_id}-${root}`) ??
    null
  };
 });
}

// 問題取得
async function loadQuestionsByYear(year) {
 const res = await fetch(`/api/get-questions?year=${year}`);
 if (!res.ok) throw new Error("問題取得失敗");
 const data = await res.json();
 return attachReadingPassages(
  (data.questions || []).map(mapRowToQuestion)
 );
}

async function loadQuestionsByTopic(topic) {
 const res = await fetch(`/api/get-questions?topic=${topic}`);
 if (!res.ok) throw new Error("問題取得失敗");
 const data = await res.json();
 return attachReadingPassages(
  (data.questions || []).map(mapRowToQuestion)
 );
}


// 1年度分を大問ごとに分割
function splitIntoBigQuestionsByYear(questions) {
 const byNum = new Map();
 questions.forEach((q) => byNum.set(q.question_number, q));

 const result = {};

 for (const def of BIG_QUESTION_RANGES) {
  const list = [];
  for (let n = def.from; n <= def.to; n++) {
   const q = byNum.get(n);
   if (!q) {
    // 1問でも欠けたらこの年度はこのモードでは使わない
    return null;
   }
   list.push(q);
  }
  result[def.id] = list;
 }
 return result;
}

// 1分野分を大問ごとに分割
function splitIntoBigQuestionsByTopic(questions) {
 const result = {};

 // 年度ごとに分ける
 const byYear = new Map();

 questions.forEach((q) => {
  const year = q.year_id;

  if(!byYear.has(year)){
   byYear.set(year, []);
  }

  byYear.get(year).push(q);
 });

 // 年度ごとに大問を整理
 for (const[year, yearQuestions] of byYear) {
  const byBig = {};
  for (const def of BIG_QUESTION_RANGES) {
   const list = yearQuestions.filter(
    (q) =>
     q.question_number >= def.from &&
     q.question_number <= def.to
   )
   .sort((a, b) => a.question_number - b.question_number);
   if (list.length > 0) {
    byBig[def.id] = list;
   }
  }
  result[year] = byBig;
 }

 return result;
}

// クイズ画面セットアップ
function setupQuizScreen(
 questions,
 yearIdForScore = null,
 topicIdForScore = null,
 retryWrongMode = false,
 retryCheckedMode = false
) {
 const quizArea = document.getElementById("quizArea");
 const resultArea = document.getElementById("resultArea");

 quizArea.innerHTML = "";
 resultArea.innerHTML = "";

 currentQuestions = questions;
 userAnswers = new Array(questions.length).fill(null);
 currentYearId = yearIdForScore;
 currentTopicId = topicIdForScore;
 isRetryWrongMode = retryWrongMode;
 isRetryCheckedMode = retryCheckedMode;

 // 通常クイズでは保存済みチェック一覧を一時データとして読み込む
 if (!retryWrongMode && !retryCheckedMode) {
  pendingCheckedQuestions = JSON.parse(
   localStorage.getItem("checkedQuestions") || "[]"
  );
 }

 renderQuestions(quizArea);
 renderSubmitButton(quizArea);

 // 60分タイマー
 startTimer(handleSubmit, 60 * 60);
}

// 単一年度モード
export async function startQuizByYear(year){
 const questions = await loadQuestionsByYear(year);
 setupQuizScreen(questions,questions[0]?.year_id ?? Number(year),null);
}

// 単一分野モード
export async function startQuizByTopic(topic){
 const questions = await loadQuestionsByTopic(topic);
 setupQuizScreen(questions,null,questions[0]?.topic_id ?? Number(topic));
}

// 複数年度ミックス
// 各大問ごとに使える年度から1つをランダム選択
// ただし大問3 / 6～9 は「1つの年度」に固定
export async function startQuizFromYears(years) {
 const quizArea = document.getElementById("quizArea");
 const resultArea = document.getElementById("resultArea");

 quizArea.innerHTML = "問題を読み込んでいます...";
 resultArea.innerHTML = "";
 stopTimer();

 try {
  // 年度ごとに問題取得
  const allYearQuestions = await Promise.all(
   years.map(async (y) => ({
    year: y,
    questions: await loadQuestionsByYear(y),
   }))
  );

  // 年度ごとに大問分割
  const perYearBig = [];
  allYearQuestions.forEach(({ year, questions }) => {
   if (!questions.length) return;
   const big = splitIntoBigQuestionsByYear(questions);
   if (big) {
    perYearBig.push({ year, big });
   }
  });

  if (!perYearBig.length) {
   quizArea.innerHTML = "有効な年度の問題が見つかりません。";
   return;
  }

  const finalQuestions = [];

  // 大問3 / 6〜9 用の「固定年度」を決める
  let fixedYearSet = null;
  for (const baseYear of years) {
   const found = perYearBig.find((y) => String(y.year) === String(baseYear));
   if (found) {
    fixedYearSet = found;
    break;
   }
  }
  if (!fixedYearSet) {
   // 指定順で見つからなかったら先頭を固定年度にする
   fixedYearSet = perYearBig[0];
  }

  for (const def of BIG_QUESTION_RANGES) {
   let chosen = null;

   if (FIXED_YEAR_BIG_IDS.has(def.id)) {
    // 大問3 / 6〜9 は固定年度から
    if (fixedYearSet.big[def.id]) {
     chosen = fixedYearSet;
    } else {
     // もし固定年度にその大問が無い場合だけ他の年度から探す
     const candidates = perYearBig.filter((y) => y.big[def.id]);
     if (!candidates.length) continue;
     chosen =
      candidates[Math.floor(Math.random() * candidates.length)];
    }
   } else {
    // それ以外の大問は年度ごとにランダム
    const candidates = perYearBig.filter((y) => y.big[def.id]);
    if (!candidates.length) continue;
    chosen =
     candidates[Math.floor(Math.random() * candidates.length)];
   }

   finalQuestions.push(...chosen.big[def.id]);
  }

  if (!finalQuestions.length) {
   quizArea.innerHTML = "問題が用意できませんでした。";
   return;
  }

  // ミックスなので year_id=0 として保存
  setupQuizScreen(finalQuestions, 0);
 } catch (err) {
  console.error("startQuizFromYears エラー:", err);
  quizArea.innerHTML = "読み込みエラーが発生しました。";
 }
}

// 複数分野ミックス
// 各大問ごとに使える分野から1つをランダム選択
// ただし大問3 / 6～9 は「1つの分野」に固定
export async function startQuizFromTopics(topics) {
 const quizArea = document.getElementById("quizArea");
 const resultArea = document.getElementById("resultArea");

 quizArea.innerHTML = "問題を読み込んでいます...";
 resultArea.innerHTML = "";
 stopTimer();

 try {
  // 選択分野の重複を除去
  const selectedTopics = [...new Set(topics.map(Number))];
  const topicCount = selectedTopics.length;

  if (
   topicCount < 1 ||
   topicCount > 4 ||
   selectedTopics.some(t => ![1, 2, 3, 4].includes(t))
  ) {
   throw new Error("有効な分野の問題が見つかりません。");
  }

  // 配列をシャッフルする関数
  function shuffleArray(items) {
   const shuffled = [...items];

   for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] =
     [shuffled[j], shuffled[i]];
   }

   return shuffled;
  }

  // 分野ごとに問題を取得
  const topicPools = {};

  const allTopicQuestions = await Promise.all(
   selectedTopics.map(async topic => ({
    topic,
    questions: await loadQuestionsByTopic(topic)
   }))
  );

  for (const { topic, questions } of allTopicQuestions) {
   if (!questions.length) {
    throw new Error(`分野${topic}の問題がありません。`);
   }

   const bigByYear =
    splitIntoBigQuestionsByTopic(questions);

   topicPools[topic] = {
    big1: [],
    big2: [],
    big3: [],
    big4: [],
    big5: [],
    reading: []
   };

   for (const year of Object.keys(bigByYear)) {
    const big = bigByYear[year];

    for (const def of BIG_QUESTION_RANGES) {
     const group = big[def.id];

     if (!group) continue;

     if (def.id === 1) {
      if (group.length !== 4) {
       throw new Error(`分野${topic}・年度${year}・大問1の問題数が不正です。`);
      }
      topicPools[topic].big1.push(group);
     } else if ([2,3,4].includes(def.id)){
      if (group.length !== 4) {
       throw new Error(`分野${topic}・年度${year}・大問${def.id}の問題数が不正です。`);
      }
      topicPools[topic][`big${def.id}`].push(group);

     } else if (def.id === 5) {
      if (group.length !== 4) {
       throw new Error(`分野${topic}・年度${year}・大問5の問題数が不正です。`);
      }
      topicPools[topic].big5.push(group);

     } else if ([6, 7, 8, 9].includes(def.id)) {
      if (group.length !== 3) {
       throw new Error(`分野${topic}・年度${year}・大問${def.id}の問題数が不正です。`);
      }
      topicPools[topic].reading.push(group);
     }
    }
   }

   // 各分野に必要なグループが揃っているか確認
   const pools = topicPools[topic];

   if (
    pools.big1.length !== 10 ||
    pools.big2.length + pools.big3.length + pools.big4.length !== 10 ||
    pools.big5.length !== 10 ||
    pools.reading.length !== 10
   ) {
    throw new Error(
     `分野${topic}の大問別グループ数が想定と異なります。`
    );
   }
  }
  
  // 3分野専用モード
  if (topicCount === 3) {

   // 大問1・大問5は年度を無視して個別抽選
   const big1Questions = [];
   const middleQuestions = [];
   const big5Questions = [];
   const readingGroups = [];

   // 大問1・大問5の5・5・6問の配分
   const big1Quotas = shuffleArray([5, 5, 6]);
   const big5Quotas = shuffleArray([5, 5, 6]);

   // 大問3があるか確認
   const hasBig3 = selectedTopics.includes(2);

   for (let i = 0; i < 3; i++) {
    const topic = selectedTopics[i];
    const pools = topicPools[topic];

    // 大問1：5・5・6問
    big1Questions.push(
     ...shuffleArray(pools.big1.flat())
      .slice(0, big1Quotas[i])
    );

    // 大問5：5・5・6問
    big5Questions.push(
     ...shuffleArray(pools.big5.flat())
      .slice(0, big5Quotas[i])
    );

    // 中間大問
    if (hasBig3) {

     if (topic === 2) {
      // 大問3は4問セット
      const group = shuffleArray(pools.big3)[0];
      middleQuestions.push(...group);

     } else if (topic === 1) {
      // 大問2から6問
      middleQuestions.push(
       ...shuffleArray(pools.big2.flat()).slice(0, 6)
      );

     } else {
      // 大問4から6問
      middleQuestions.push(
       ...shuffleArray(pools.big4.flat()).slice(0, 6)
      );
     }

    } else {
     if (topic === 1) {
      // 大問2から6問
      middleQuestions.push(
       ...shuffleArray(pools.big2.flat()).slice(0, 6)
      );

     } else {
      // 大問4から5問
      middleQuestions.push(
       ...shuffleArray(pools.big4.flat()).slice(0, 5)
      );
     }
    }
   }

   // 文章問題：2・1・1グループ
   // 1グループは必ず3問セット
   const doubleReadingIndex =
    Math.floor(Math.random() * 3);

   for (let i = 0; i < 3; i++) {
    const topic = selectedTopics[i];
    const pools = topicPools[topic];

    const count = i === doubleReadingIndex ? 2 : 1;

    readingGroups.push(
     ...shuffleArray(pools.reading).slice(0, count)
    );
   }

   // 文章問題の3問セットを維持して展開
   const readingQuestions = [];

   for (const group of shuffleArray(readingGroups)) {
    readingQuestions.push(...group);
   }

   // 大問ごとに問題番号を昇順にする
   big1Questions.sort(
    (a, b) => a.question_number - b.question_number
   );

   middleQuestions.sort(
    (a, b) => a.question_number - b.question_number
   );

   big5Questions.sort(
    (a, b) => a.question_number - b.question_number
   );

   // 最終問題を構成
   const finalQuestions = [
    ...big1Questions,
    ...middleQuestions,
    ...big5Questions,
    ...readingQuestions
   ];

   // 出題数の検証
   if (
    big1Questions.length !== 16 ||
    middleQuestions.length !== 16 ||
    big5Questions.length !== 16 ||
    readingQuestions.length !== 12 ||
    finalQuestions.length !== 60
   ) {
    throw new Error(
     "3分野モードの出題数が正しくありません。"
    );
   }

   console.log("3分野モード出題結果:", {
    selectedTopics,
    big1: big1Questions.length,
    middle: middleQuestions.length,
    big5: big5Questions.length,
    reading: readingQuestions.length,
    topicCounts: selectedTopics.map(topic => ({
     topic,
     count: finalQuestions.filter(
      q => Number(q.topic_id) === topic
     ).length
    })),
    total: finalQuestions.length
   });

   setupQuizScreen(finalQuestions, null, 0);
   return;
  }

  // 分野ごとの抽選数を決める
  let fourGroupQuotas;
  let readingQuotas;

  if (topicCount === 1) {
   fourGroupQuotas = [[4, 4, 4]];
   readingQuotas = [4];

  } else if (topicCount === 2) {
   fourGroupQuotas = [
    [2, 2, 2],
    [2, 2, 2]
   ];
   readingQuotas = [2, 2];

  } else if (topicCount === 4) {
   fourGroupQuotas = [
    [1, 1, 1],
    [1, 1, 1],
    [1, 1, 1],
    [1, 1, 1]
   ];
   readingQuotas = [1, 1, 1, 1];

  }

  // 抽選したグループを格納
  const big1Groups = [];
  const middleGroups = [];
  const big5Groups = [];
  const readingGroups = [];

  for (let i = 0; i < topicCount; i++) {
   const topic = selectedTopics[i];
   const pools = topicPools[topic];
   const quotas = fourGroupQuotas[i];

   big1Groups.push(
    ...shuffleArray(pools.big1).slice(0, quotas[0])
   );

   // 大問2・3・4をまとめて抽選
    const availableMiddle = [
     ...pools.big2,
     ...pools.big3,
     ...pools.big4
    ];

    middleGroups.push(
     ...shuffleArray(availableMiddle).slice(0, quotas[1])
    );

    big5Groups.push(
     ...shuffleArray(pools.big5).slice(0, quotas[2])
    );

    readingGroups.push(
     ...shuffleArray(pools.reading).slice(0, readingQuotas[i])
    );
   }

  // 大問ごとにグループの順番をシャッフル
  const selectedGroups = [
   ...shuffleArray(big1Groups),
   ...shuffleArray(middleGroups),
   ...shuffleArray(big5Groups),
   ...shuffleArray(readingGroups)
  ];

  // グループ内の問題順は維持する
  const finalQuestions = [];

  for (const group of selectedGroups) {
   finalQuestions.push(...group);
  }

  // 最終確認
  if (
   big1Groups.length !== 4 ||
   middleGroups.length !== 4 ||
   big5Groups.length !== 4 ||
   readingGroups.length !== 4 ||
   finalQuestions.length !== 60
  ) {
   throw new Error("大問別の出題数が正しくありません。");
  }

  console.log("分野別出題結果:", {
   selectedTopics,
   big1: big1Groups.length * 4,
   middle: middleGroups.length * 4,
   big5: big5Groups.length * 4,
   reading: readingGroups.length * 3,
   total: finalQuestions.length
  });

  // ミックスなので年度なし・分野IDは0として保存
  setupQuizScreen(finalQuestions, null, topicCount === 1 ? selectedTopics[0] : 0);

   } catch (err) {
    console.error("startQuizFromTopics エラー:", err);
    quizArea.innerHTML = "読み込みエラーが発生しました。";
   }
  }

// 間違えた問題のみ
export async function retryWrongQuestions() {
 const wrongs = JSON.parse(localStorage.getItem("wrongQuestions") || "[]");
 if (!wrongs.length) {
  alert("間違えた問題がありません");
  return;
 }
 try {
  const restored = await restoreReadingPassages(wrongs);
  setupQuizScreen(restored, null, null, true, false);
 } catch (err) {
  console.error("間違えた問題の読み込みエラー:", err);
  alert("問題の読み込みに失敗しました");
 }
}

// チェックした問題のみ
export async function retryCheckedQuestions() {
 const checked = JSON.parse(localStorage.getItem("checkedQuestions") || "[]");
 if (!checked.length) {
  alert("チェックした問題がありません");
  return;
 }
 try {
  const restored = await restoreReadingPassages(checked);
  setupQuizScreen(restored, null, null, false, true);
 } catch (err) {
  console.error("チェック問題の読み込みエラー:", err);
  alert("問題の読み込みに失敗しました");
 }
}

// 画像ライトボックス
function setupImageLightbox() {
 const overlay = document.getElementById("imageLightbox");
 const overlayImg = document.getElementById("imageLightboxImg");

 if (!overlay || !overlayImg) return;

 document.querySelectorAll("img.question-image").forEach((img) => {
  img.onclick = () => {
   overlayImg.src = img.src;
   overlay.classList.add("show");
  };
 });

 overlay.onclick = () => {
  overlay.classList.remove("show");
 };
}

// 問題1問のDOM 9択(Q49～60)は3×3グリッド表示
function createQuestionBlock(q, index) {
 const div = document.createElement("div");
 div.className = "question-block";

 // Q番号とチェックボックス
 const titleP = document.createElement("p");
 titleP.className = "question-title";

 const questionTitle = document.createElement("strong");
 questionTitle.textContent = `Q${index + 1}`;
 titleP.appendChild(questionTitle);

 // 復習モード以外チェックボックス表示
 if(!isRetryWrongMode && !isRetryCheckedMode){
  const checkLabel = document.createElement("label");
  checkLabel.style.marginLeft = "20px";

  const checkInput = document.createElement("input");
  checkInput.type = "checkbox";

  // 保存済みチェック問題を読み込む
   const checkedQuestions = JSON.parse(
    localStorage.getItem("checkedQuestions") || "[]"
   );

   // すでにチェック済みならチェックを入れる
   checkInput.checked = checkedQuestions.some(
    item =>
     item.year_id === q.year_id &&
     item.question_number === q.question_number
   );

   // チェック状態が変更されたとき
   checkInput.addEventListener("change", () => {
    const existingIndex = pendingCheckedQuestions.findIndex(
     item =>
      item.year_id === q.year_id &&
      item.question_number === q.question_number
    );

    if (checkInput.checked) {
     if (existingIndex === -1) {
      pendingCheckedQuestions.push(q);
     }
    } else {
     if (existingIndex !== -1) {
      pendingCheckedQuestions.splice(existingIndex, 1);
     }
    }
   });

  const checkText = document.createElement("span");
  checkText.textContent = "後で復習する";

  checkLabel.appendChild(checkInput);
  checkLabel.appendChild(checkText);
  titleP.appendChild(checkLabel);
 }
 div.appendChild(titleP);

 // 画像
 if (q.image) {
  const img = document.createElement("img");
  img.src = q.image;
  img.className = "question-image";
  img.style.maxWidth = "400px";
  img.style.margin = "10px 0";
  img.style.display = "block";
  div.appendChild(img);
 }

 // 長文
 if (q.readingPassage) {
  const passageDiv = document.createElement("div");
  passageDiv.className = "reading-passage";
  passageDiv.innerHTML = q.readingPassage.replace(/\n/g, "<br>");
  div.appendChild(passageDiv);
 }

 // 問題文
 const textP = document.createElement("p");
 textP.className = "question-text";
 textP.innerHTML = makeQuestionDisplayText(q);
 div.appendChild(textP);

 // 9択かどうか
 const isNineChoices =
  q.choices.length === 9 ||
  (q.question_number >= 49 && q.question_number <= 60);

 // 選択肢コンテナ
 let container = div;
 if (isNineChoices) {
  const grid = document.createElement("div");
  grid.className = "choices-grid-9";
  container = grid;
  div.appendChild(grid);
 }

 // 選択肢
 q.choices.forEach((c, idx) => {
  const label = document.createElement("label");
  label.className = "choice-row";

  const input = document.createElement("input");
  input.type = "radio";
  input.name = `q${index}`;
  input.value = String(idx);

  const span = document.createElement("span");
  span.innerHTML = c.replace(/\n/g, "<br>");

  label.appendChild(input);
  label.appendChild(span);
  container.appendChild(label);
 });

 return div;
}

// 大問アコーディオン
function renderQuestions(quizArea) {
 quizArea.innerHTML = "";

 BIG_QUESTION_RANGES.forEach((def) => {
  const list = currentQuestions.filter(
   (q) => q.question_number >= def.from && q.question_number <= def.to
  );

  if (!list.length) return;

  const section = document.createElement("section");
  section.className = "big-question"; // 初期は閉じた状態（CSSで big-body が非表示）

  const header = document.createElement("button");
  header.className = "big-header";
  header.textContent = `大問${def.id}（${def.label}）`;
  header.type = "button";

  header.onclick = () => {
   section.classList.toggle("open"); // .open になると big-body が表示
  };

  const body = document.createElement("div");
  body.className = "big-body";

  list.forEach((q) => {
   const index = currentQuestions.indexOf(q);
   body.appendChild(createQuestionBlock(q, index));
  });

  section.appendChild(header);
  section.appendChild(body);
  quizArea.appendChild(section);
 });

 setupImageLightbox();
}

// 解答送信ボタン
function renderSubmitButton(quizArea) {
 const btn = document.createElement("button");
 btn.textContent = "解答を送信";
 btn.style.marginTop = "20px";
 btn.onclick = handleSubmit;
 quizArea.appendChild(btn);
}

// 採点処理（年度・分野表示付き）
async function handleSubmit() {
 stopTimer();

 const quizArea = document.getElementById("quizArea");
 const resultArea = document.getElementById("resultArea");

 const userId = Number(sessionStorage.getItem("userId"));
 if (!Number.isInteger(userId)) {
  console.error("userId が不正です", userId);
  return;
 }


 currentQuestions.forEach((q, i) => {
  const selected = document.querySelector(`input[name="q${i}"]:checked`);
  userAnswers[i] = selected ? Number(selected.value) : null;
 });

 let score = 0;
 let wrongQuestions = [];
 let categoryStats = {};
 let topicStats = {};

 let detail = "";

 currentQuestions.forEach((q, i) => {
  const ans = userAnswers[i];
  const ok = ans === q.correctIndex;

  // 年代別用の分野別集計
  if (!categoryStats[q.category])
   categoryStats[q.category] = { correct: 0, total: 0 };

  categoryStats[q.category].total++;

  // 学習分野別の集計
  if (!topicStats[q.topic_id])
   topicStats[q.topic_id] = { correct: 0, total: 0 };

  topicStats[q.topic_id].total++;

  if (ok) {
   categoryStats[q.category].correct++;
   topicStats[q.topic_id].correct++;
   score++;
  } else {
   wrongQuestions.push(q);
  }

  const yearLabel = q.year_id ? formatYearJP(q.year_id) : "年度不明";
  const topicLabel = q.topic_id ? formatTopicJP(q.topic_id) : "分野不明";
  const headerLabel = `Q${i + 1} (${yearLabel}・${topicLabel}・問${q.question_number})`;

  detail += `
   <div style="margin-bottom:1em;">
    <strong>${headerLabel}</strong><br>
    あなたの答え: ${ans != null ? q.choices[ans] : "未選択"}<br>
    正解: ${q.choices[q.correctIndex]}<br>
    <span style="color:${ok ? "green" : "red"};">${ok ? "正解" : "不正解"}</span>
   </div>
  `;
 });

 const total = currentQuestions.length;
 const percent = (score / total) * 100;

 let passedAll = true;
 let totalCorrect = 0;

 for (const cat in categoryStats) {
  const st = categoryStats[cat];
  const ratio = st.correct / st.total;

  totalCorrect += st.correct;

  if (ratio < 0.5) passedAll = false;

 }

 // 学習分野別成績の表示
 let topicText = "<h3>学習分野別成績</h3>";

 for (const topicId in topicStats) {
  const st = topicStats[topicId];
  const p = ((st.correct / st.total) * 100).toFixed(1);
  const topicName = formatTopicJP(topicId);
  topicText += `<p>${topicName}: ${st.correct}/${st.total}（${p}%）</p>
 `;
}
 const passed = passedAll && totalCorrect / total >= 0.7;

 resultArea.innerHTML =
  `
  <h2>結果まとめ</h2>
  <p>正解数: ${score}/${total}（${percent.toFixed(1)}%）</p>
  ${topicText}
  <h2 style="color:${passed ? "green" : "red"};">
   ${passed ? "合格" : "不合格"}
  </h2>
  <button onclick="location.href='Main.html'">メインへ</button>
  <button onclick="location.reload()">もう一度</button>
  <hr>
  ` +
  detail;


 // 間違えた問題保存
 if (wrongQuestions.length)
  localStorage.setItem("wrongQuestions", JSON.stringify(wrongQuestions));
 else localStorage.removeItem("wrongQuestions");

 // 通常クイズのみチェック問題を確定保存
 if (!isRetryWrongMode && !isRetryCheckedMode) {
  localStorage.setItem(
   "checkedQuestions",
   JSON.stringify(pendingCheckedQuestions)
  );
 }

// チェック問題の復習：正解した問題だけ一覧から削除
if (isRetryCheckedMode) {
 const saved = JSON.parse(
  localStorage.getItem("checkedQuestions") || "[]"
 );

 const remaining = saved.filter(savedQuestion => {
  const answeredIndex = currentQuestions.findIndex(
   q =>
    q.year_id === savedQuestion.year_id &&
    q.question_number === savedQuestion.question_number
  );

  // 今回の復習対象でなければ残す
  if (answeredIndex === -1) return true;

  // 不正解・未回答なら残す
  return userAnswers[answeredIndex] !==
   currentQuestions[answeredIndex].correctIndex;
 });

 localStorage.setItem(
  "checkedQuestions",
  JSON.stringify(remaining)
 );
}

// 復習モードでは統計・スコアを保存しない
if (isRetryWrongMode || isRetryCheckedMode) {
 quizArea.style.display = "none";
 window.scrollTo({ top: 0, behavior: "smooth" });
 return;
}

// 回答＋スコアを一括送信(submit-result)
const answersPayload = currentQuestions.map((q, i) => {
 const ans = userAnswers[i];
 return {
  user_id: userId,
  year_id: q.year_id,
  topic_id: q.topic_id,
  question_number: q.question_number,
  category: q.category,
  is_correct: ans === q.correctIndex,
 };
});

let saveOk = false;

try {
 const res = await fetch("/api/submit-result", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  // 画面遷移やタブ閉じでも送信が落ちにくくなる
  keepalive: true,
  body: JSON.stringify({
   user_id: userId,
   year_id: currentYearId,
   topic_id: currentTopicId,
   score,
   total,
   percent,
   pass: passed,
   category_stats: categoryStats,
   topic_stats: topicStats,
   answers: answersPayload,
  }),
 });

 if (!res.ok) {
  const text = await res.text();
  console.error("submit-result API エラー:", text);
  alert("解答の保存に失敗しました");
 } else {
  console.log("解答・スコア一括保存成功");
  saveOk = true;
 }
} catch (e) {
 console.error("submit-result 通信エラー:", e);
 alert("サーバーに接続できませんでした");
}

// 保存に成功したときだけ非表示などを実行
if (saveOk) {
 quizArea.style.display = "none";
 window.scrollTo({ top: 0, behavior: "smooth" });
}

}
