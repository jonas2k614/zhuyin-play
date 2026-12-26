# 注音符號小樂園（Zhuyin Play）

專為 **4 至 6 歲學前幼兒** 設計的純前端離線 PWA 注音學習遊戲。零建置工具、免登入、無廣告、支援直向與橫向自適應，並直接複用 [`jonas2k614/neon-drift`](https://github.com/jonas2k614/neon-drift) 的輕量引擎核心（`SafeStorage`、`SynthAudio`、`ParticleSystem`）與 GitHub Pages 自動部署流程。

## 線上遊玩

部署於 GitHub Pages：`https://jonas2k614.github.io/zhuyin-play/`

## 核心特色

- **三大低挫折、高回饋玩法**：
  1. **探索字卡（Explore）**：37 個教育部標準注音符號、嘴型口訣、2 組生活例詞圖卡（支援圖片失敗自動降級 Emoji）與左右滑動翻頁。
  2. **聽音找泡泡（Listening Quiz）**：每回合 5 題；Lv.1 出 3 選項（跨類干擾），Lv.2–3 出 4 選項（優先抽取易混淆音 `confusables`），答錯零扣分並語音鼓勵重聽。
  3. **聲調溜滑梯（Tone Ride）**：內建 `ㄇㄚ`、`ㄅㄚ`、`ㄉㄚ` 三組幼兒熟悉家族與 SVG 視覺化聲調滑梯軌道，答對時小星星沿軌道滑行慶祝。
- **六大幼兒防誤觸機制**：≥72px 超大熱區與安全間距、全域點擊冷卻（預設 700ms）、返回鍵 3 秒雙重緩衝、家長閘門（長按鎖頭 2 秒或算術驗證）、禁用系統選字與雙擊放大、Safe Area 安全留白。
- **雙軌語音引擎**：優先播放 `./assets/audio/{id}.mp3`，缺檔無縫降級 `window.speechSynthesis`（`zh-TW` 搭配 `tts_hint`），並強制取消前一段語音避免重疊。
- **離線分流快取 PWA**：`./assets/*` 採 Cache-First，核心檔案與 `./data/zhuyin_db.json` 採 Network-First + 2 秒逾時退回快取。
- **換機安全網**：`localStorage`（`zhuyin_play_state_v1`）支援 JSON 備份匯出與比對時間戳記匯入。

## 本機開發與測試

無須安裝任何 npm 套件，直接啟動任一靜態伺服器即可開啟：

```bash
python3 -m http.server 8765
```

執行 Node.js 22 內建單元測試：

```bash
node --test tests/zhuyin.test.mjs
```

## 音源與授權條款

- **程式碼授權**：MIT License
- **37 個標準注音單音（`assets/audio/zy_01.mp3`～`zy_37.mp3`）**：
  - 2017 © 教育部，《國語注音符號手冊》開放部件。
  - 依「[創用 CC 姓名標示 4.0 國際版本（CC BY 4.0）](https://creativecommons.org/licenses/by/4.0/deed.zh_TW)」授權條款提供。
- **例詞與聲調短音檔**：以台灣國語 Neural TTS（`zh-TW-HsiaoChenNeural`）預先生成為靜態 `.mp3` 離線播放，並保留瀏覽器 Web Speech API 與家長設定聲線選擇器作為備援。

