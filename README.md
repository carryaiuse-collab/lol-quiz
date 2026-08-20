# LCP 鐵粉段位賽：召喚師終極知識挑戰

十題 LCP 知識問答，答完給段位與分數，成績上公開排行榜。中英雙語。

**線上版：** https://carryaiuse-collab.github.io/lol-quiz/

## 檔案

| 檔案 | 用途 |
|---|---|
| `index.html` | 整個網站。題庫、樣式、Firestore 讀寫全都在這一個檔案裡 |
| `bg.jpg` | 背景圖（1920×1080） |
| `firestore.rules` | Firestore 安全規則，**需手動貼到 Firebase Console 才會生效** |
| `firestore.indexes.json` | 排行榜查詢所需的複合索引定義 |

## 後端

Firebase Firestore，collection `quiz_results`。

- 寫入：每次完成測驗新增一筆（匿名，不需登入）
- 讀取：`where(quizTitle) + orderBy(score desc) + orderBy(timeTakenSec asc) + limit(20)`
  → 需要 `quizTitle ASC, score DESC, timeTakenSec ASC` 這組複合索引

index.html 裡的 Firebase 設定（含 apiKey）是**公開資訊**，用來識別專案而非驗證身分。
實際的存取控制全靠 `firestore.rules`。

## 已知取捨

題目與正確答案都在前端 JS 裡，查看原始碼即可看到；也能繞過網頁直接寫入 Firestore。
`firestore.rules` 擋掉了亂寫欄位、改分、刪榜，但擋不住認真作弊的人。
這是刻意的取捨——換取「不需要後端、零維運成本」。
若日後需要真正的防作弊，計分要移到後端驗證。

## 本機預覽

```
python -m http.server 8901 --directory .
```
