// public/js/quiz-page-main.js
import{startQuizByYear,startQuizByTopic,startQuizFromYears,startQuizFromTopics,retryWrongQuestions,retryCheckedQuestions} from "./quiz-core.js";

console.log("クイズページ メインスクリプト起動");

// ログインチェック（最重要）
window.addEventListener("DOMContentLoaded", () => {
 if (!sessionStorage.getItem("username")) {
  console.warn("未ログイン → Login.html へ");
  location.href = "Login.html";
  return;
 }
 const params = new URLSearchParams(window.location.search);

 const retryWrong = params.get("retryWrong");
 const retryChecked = params.get("retryChecked");
 const yearsParamRaw = params.get("years");
 const yearParam = params.get("year");
 const topicsParamRaw = params.get("topics");
 const topicParam = params.get("topic");

 console.log("クエリ解析:", {
  retryWrong,
  retryChecked,
  yearsParamRaw,
  yearParam,
  topicsParamRaw,
  topicParam,
 });

 // ①間違えた問題モード
 if(retryWrong == "1"){
  console.log("retryWrongQuestions()を実行");
  retryWrongQuestions();
  return;
 }

 // ②チェックした問題モード
 if(retryChecked == "1"){
  console.log("retryCheckedQuestions()を実行");
  retryCheckedQuestions();
  return;
 }

 // ③複数年度ミックスモード
 if (yearsParamRaw) {
  const yearList = yearsParamRaw
   .split(",")
   .map((s) => s.trim())
   .filter((s) => /^[0-9]+$/.test(s));

  const uniqueYears = Array.from(new Set(yearList));

  if (uniqueYears.length === 0) {
   document.getElementById("quizArea").textContent =
    "年度指定が正しくありません。";
   return;
  }

  if (uniqueYears.length === 1) {
   console.log("年度1つのため startQuizByYear() に切り替え:", uniqueYears[0]);
   startQuizByYear(uniqueYears[0]);
   return;
  }
  console.log("複数年度ミックス:", uniqueYears);
  startQuizFromYears(uniqueYears);
  return;
 }

 // ④複数分野ミックスモード
 if (topicsParamRaw) {
  const topicList = topicsParamRaw
   .split(",")
   .map((s) => s.trim())
   .filter((s) => /^[0-9]+$/.test(s));

  const uniqueTopics = Array.from(new Set(topicList));

  if (uniqueTopics.length === 0) {
   document.getElementById("quizArea").textContent =
    "分野指定が正しくありません。";
   return;
  }

  console.log("複数分野ミックス:", uniqueTopics);
  startQuizFromTopics(uniqueTopics);
  return;
 }

 // ⑤ 単一年度モード
 if(yearParam){
  console.log("単一年度モード:",yearParam);
  startQuizByYear(yearParam);
  return;
 }

 // ⑥ 単一分野モード
 if(topicParam){
  console.log("単一分野モード:",topicParam);
  startQuizByTopic(topicParam);
  return;
 }

 // ⑦ 何も指定なし
 document.getElementById("quizArea").textContent = 
  "クエリパラメータで年度・分野が指定されていません。(例：?year=201601)";
});