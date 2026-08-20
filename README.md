# LCP 鐵粉段位賽：召喚師終極知識挑戰

十題 LCP 知識問答，答完給段位與分數，成績上公開排行榜。中英雙語。

**線上版：** https://carryaiuse-collab.github.io/lol-quiz/

## 架構

GitHub Pages（純靜態前端）＋ Google Apps Script（API）＋ Google 試算表（資料）。
不需要任何伺服器，也不需要開電腦。

| 檔案 | 用途 |
|---|---|
| `index.html` | 測驗本體。題庫、樣式、API 呼叫全都在這一個檔案裡 |
| `board.html` | **投影用即時看板**（見下） |
| `bg.jpg` | 背景圖（1920×1080） |
| `qr.svg` / `qr.png` | 參加用 QR Code，指向本站首頁 |
| `apps-script/Code.gs` | 後端。貼在試算表所綁定的 Apps Script 專案裡 |

## 活動現場怎麼用

1. **QR Code**：`qr.svg`（向量，印刷／投影用）或 `qr.png`。掃描後直接進測驗頁。
   容錯等級 Q，斜角拍攝或投影變形仍可讀。
2. **投影看板**：把 https://carryaiuse-collab.github.io/lol-quiz/board.html
   開全螢幕（F11）投出去。每 8 秒自動更新前 10 名，左側常駐 QR 與參加人數，
   所以晚到的觀眾隨時能加入。
   - 網路中斷時**保留最後一次成功的資料**，只把右上角狀態燈轉紅，不會變空白
   - 新進榜的名次會閃一下橘光
   - 版面用 vw 單位，1080p 到 4K 投影機都自動縮放

**後端資源（皆屬 carryaiuse@carry.live）**

- 試算表：`LCP 鐵粉段位賽 排行榜`，資料在 `results` 分頁
- Apps Script 專案：`LCP 排行榜 API`，部署為網頁應用程式（執行身分＝擁有者，存取權＝所有人）

## 待辦：換成自訂網域

目前網址會露出 GitHub 帳號名稱。改用 `carry.live` 的子網域可讓網址列、QR、分享卡
全部乾淨。**順序不能顛倒**——只要 repo 裡出現 `CNAME` 檔案，GitHub 就會立刻把站台
切到該網域，DNS 還沒生效的話線上會直接掛掉。

1. 到 carry.live 的 DNS（GoDaddy）新增一筆：

   | 類型 | 主機名稱 | 指向 | TTL |
   |---|---|---|---|
   | CNAME | `quiz` | `carryaiuse-collab.github.io` | 預設即可 |

2. 等生效（`nslookup -type=CNAME quiz.carry.live` 查得到即可）
3. `python tools/switch-domain.py quiz.carry.live`
   —— 會先驗證 DNS，沒生效就拒絕執行；通過才改寫所有網址、寫 CNAME、重產並**解碼驗證** QR
4. `git add -A && git commit && git push`
5. GitHub repo → Settings → Pages → 等憑證簽發完成後勾選 **Enforce HTTPS**

**QR 要等網址定案後再印**，換網址後舊的 QR 就失效。

## API

只有兩個動作。**刻意沒有刪除端點**，所以外部無法清空排行榜。

| 動作 | 請求 |
|---|---|
| 讀排行榜 | `GET ?action=leaderboard&title=<測驗標題>` → 前 20 名，依分數高、用時短排序 |
| 送出成績 | `POST`，body 為 JSON（`Content-Type: text/plain` 以避開 CORS preflight） |

送出的成績一律由伺服器重新檢查，關鍵是 `score` 必須等於 `correctCount * 10`。
實測拒絕的案例：分數與答對數不符、超出上限、負數時間、非整數、題數被竄改、壞掉的 JSON。
`createdAt` 一律採用伺服器時鐘，不接受前端送來的日期。

## 已知取捨

`/exec` 端點網址會出現在網頁原始碼裡——公開的靜態網站必然如此，無法隱藏。
任何人都能直接對它送資料，但送進來的東西由 `Code.gs` 決定收不收，而且沒有刪除的路。
（這與驗票系統不同：那邊的 exec 網址帶 token 且視為機密，這裡是刻意公開的。）

題目與正確答案都在前端 JS 裡，查看原始碼即可看到。擋得住亂送分數，擋不住
「先看原始碼再作答」。這是換取零維運成本的取捨；要真正防堵，答案得移到後端比對。

要刪掉惡意暱稱或不當紀錄，直接在試算表裡刪那一列即可。

## 本機預覽

```
python -m http.server 8901 --directory .
```
