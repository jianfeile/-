# 公民考试中文题库

法国公民考试（examen civique：多年居留卡、十年居留卡、入籍）的中文练习网页：法语原题，逐题中文翻译和讲解，
中文考点速记，考生回忆（机经），模拟考试，错题本，生词表。
纯静态网页，没有服务器，没有依赖，手机上直接打开（微信内置浏览器可用）。

本项目不是官方网站。知识题题干来自法国内政部公布的官方清单（formation-civique.interieur.gouv.fr，
Licence Ouverte 2.0）；选项、中文翻译、讲解和情景练习题为本项目编写。

## 目录

```
site/                 要上线的网页，整个文件夹直接部署
  index.html app.css app.js
  config.js           价格、付款链接、联系方式（卖家自己改）
  data/free.json      免费试用题（明文）
  data/bank.json      完整题库和考点速记（加密，需要解锁码才能打开）
  data/centres.json   考场名单（France Éducation International 官网公开的名单，免费页面“报名”使用）
  data/sheet.json     “考前一页”的内容（免费页面，每一条都能在题库或考点速记里找到出处）
  data/dict.json      题目里出现的法语词的中文释义（做题时点词查看，模考里不提供）
  sw.js               离线缓存：打开过一次后，没有网络也能用
functions/api/unlock.js   付款后自动解锁的函数（Cloudflare Pages Functions）
server/unlock-core.mjs    函数的全部逻辑，测试时直接调用
tools/
  bank.mjs            生成题库、加解锁码、导出题库原文
  test.cjs            浏览器自动测试
  preview.mjs         把整个网页打成一个文件
  icons.cjs           生成图标
  map.mjs             生成“考前一页”的法国地图（轮廓来自 Natural Earth，公有领域；写入 sheet.json 的 map）
```

题库原文（`content/`）和解锁码不放进仓库。原文可以随时用任意一个有效解锁码从 `data/bank.json` 里导出。

## 本地运行

```
cd site && python3 -m http.server 8080      # 打开 http://localhost:8080
```

解锁功能需要 https 或 localhost（浏览器的加密接口只在安全环境下可用）。

## 上线

用 Cloudflare Pages（免费）。项目的根目录选 `civique-zh`，构建命令留空，输出目录是 `site`（`wrangler.toml` 里已经写好）。
`functions/` 里的函数会自动部署成 `/api/unlock`，只有它会消耗函数额度，其余都是静态文件。

没有函数的托管（或把整个网页打成一个文件时）也能用：把 `site/config.js` 里的 `api` 设为空字符串，此时只支持手动发放的解锁码。

## 网上收款，付款后自动解锁

1. 在 Stripe 建一个 Payment Link，“付款后”选跳转到自己的网站：`https://你的域名/?paid={CHECKOUT_SESSION_ID}`（花括号部分原样填写）。
2. 把 Payment Link 的地址填进 `site/config.js` 的 `payUrl`。
3. 在托管平台给函数设置两个密钥（不要写进仓库）：
   - `STRIPE_KEY`：Stripe 的受限密钥，只勾选 Checkout Sessions 的读取权限；
   - `CONTENT_KEY`：题库密钥，`node tools/bank.mjs key --code XXXX-XXXX-XXXX` 的输出。
   可选：`PAYMENT_LINK`（`plink_...`，只认这一个收款链接的付款）、`REVOKED`（作废的解锁码，逗号分隔）。

### 在微信里付款

微信自带的浏览器打不开 Stripe 的付款页（微信支付在那里只会显示一个让这部手机自己扫的二维码），所以在微信里，付款按钮（`buyButton`，带 `wxpay`）不跳转，而是打开一个说明（`ACT['wx-pay']`）：点右上角 ···，在 Safari / 浏览器中打开，再付款；支付宝会跳 App，微信支付截屏后在扫一扫里从相册选取。见过这个说明的人在使用记录里记为 `sum.wx`。上线第一周的数据：微信里打开的 90 人没有一个付费，浏览器里打开的 56 人付了 4 个。

### 搜索引擎能读的页面

`site/guide/` 是六篇中文指南加目录页，纯静态 HTML（`guide.css` 独立样式），每页有 canonical、描述、结构化数据，底部链接进题库并带 `utm_source=guide`。事实来自题库里已核对官方来源的说明（`vAbout`、`vRegister`、`CHK_RES`），改规则时两边都要改。`site/sitemap.xml` 和 `site/robots.txt` 列出可收录的页面、屏蔽后台。新增指南页要加进 sitemap。

### 电脑上打开

手机和电脑是同一个页面。宽度 980px 起，`index.html` 里的 `<aside id="side">` 显示为左侧固定栏：一段介绍、本页的二维码（`sideQr()` 按需加载 `vendor/qrcode.js`，访客带着的推荐码会一起编进二维码）和几条说明；应用本体和底部标签栏整体右移 `--side`（400px）。手机上这一栏不显示，样式全在 `app.css` 末尾一个媒体查询里。

### 发布前

改了 `site/` 里的脚本或样式后，先运行 `node tools/stamp.mjs`：它把每个文件的指纹写进页面（`app.js?v=…`），手机就不会继续用缓存里的旧文件。测试会检查指纹是否最新。

### 管理后台的界面

- 源码在 `admin-src/`（React + Vite + Tailwind，初稿由 AI Studio 生成），构建结果提交在 `site/admin/`，网址 `/admin/`。改了源码后：`cd admin-src && npm install && npm run build`，再提交 `site/admin/`。
- 地址后加 `?demo=1` 用内置的演示数据，不连接口。
- 接口说明见 `server/admin-core.mjs`、`server/auth.mjs`、`server/sales-core.mjs`。旧版界面暂时保留在 `/admin-old.html`。

### 管理后台、使用记录、题库更正

- 需要一个 Cloudflare D1 数据库，在 `wrangler.toml` 里绑定为 `DB`。没有绑定时网站照常工作，只是不记录。表在第一次使用时自动建立（`server/store.mjs`）。
- 应用隔一会儿向 `/api/sync` 报一次学习记录（`server/admin-core.mjs`）：付费用户以解锁码识别，付款时记下邮箱和推荐人；访客以随机设备编号识别。购买条款页写明了收集的内容。
- 进度跟人走：登录或解锁后，应用启动时和登录时向 `/api/sync` 带 `pull: 1` 要一份合并后的进度（服务端把各设备报上来的 `state` 合并：每题取时间更新的记录，每天取更大的次数，模考按时间去重，各保留 10 场）。“清空练习记录”记一个 `resetAt` 时间，之前的记录不会从别的设备合并回来。
- 备份：后台“安全”页“导出全部数据”（`op: export`）把所有表下载成一个 JSON 文件（不含后台设备的密钥）。
- 自动备份：设置了 `BACKUP_KEY`（≥24 位）之后，`GET /api/backup`（`Authorization: Bearer <BACKUP_KEY>`）返回同样的导出。在一个**私有**仓库里放一个每天运行的 GitHub Actions 工作流去抓取并提交（样例在开发记录里；这个公开仓库不能放备份，里面有用户的手机号和邮箱）。
- `site/admin.html`（管理密码 `ADMIN_KEY`）：用户列表和每个人的学习情况、谁的链接带来了谁、题库更正。
- 登录（`config.js` 的 `login`）：做完第一组（10 题）之后问手机号或邮箱，不验证，可以跳过；填付款邮箱的买家当场解锁。登录的人在后台以 `u:<手机号或邮箱>` 一行显示。
- 解锁码：后台可以生成解锁码（每个只能用在第一台输入它的设备上，可“换设备”重置）和作废任何解锁码；被作废的码，用着它的设备下次打开时回到试用。付款后自动发的码不限设备。
- 后台登录（`server/auth.mjs`）：管理密码 `ADMIN_KEY`；再设机密 `ADMIN_TOTP`（验证器密钥，base32）后，还要验证器 App 的 6 位数字。登录成功得到 12 小时有效的通行证，存在浏览器的会话存储里。用密码登录后可以在“安全”栏给这台设备设一个手势：之后 30 天内这台设备滑手势就能进（设备上存一个随机密钥，服务器核对密钥和手势；连错 5 次忘掉这台设备）。验证器丢了：在 Cloudflare 删掉 `ADMIN_TOTP` 再部署一次，就回到只用密码。开了验证器时密码可以短到 8 位，否则至少 16 位；15 分钟内输错 8 次，后台锁到这 15 分钟过完。改了任何机密后要重新部署才生效。
- 设备上限：一次购买最多在 5 台设备上解锁（同一部手机的微信、浏览器、桌面图标各算一台）（可用变量 `DEVICE_LIMIT` 改），后台可以清空某个买家的设备。
- 推荐人自己的页面：`/partner#<key>`（`site/partner.html`、`server/partner-core.mjs`）。每个推荐人一个随机钥匙，后台“推广”里“推荐人后台”复制；页面显示带来的人数、付费、佣金、自己的链接和海报，不含任何人的联系方式和位置。`ref-view-new` 换钥匙，旧链接失效。
- 六张一组的海报（`Poster.six`）：每张一句标题加一张真实截图，截图在 `site/posters/`（iPhone 13 尺寸、宽 780）。网站界面改了之后要重截：`scratchpad` 里的 `set6/shots.cjs`、`shots2.cjs`、`shot3.cjs` 对着本地副本截，再缩到 780 宽存回去。字体在 `site/fonts/`：思源宋体 Black（标题）、思源黑体（正文），用 pyftsubset 按题库用到的字裁过，SIL Open Font License。
- 其他几种海报（机经、这题你会吗、朋友推荐、综合、多年卡、十年卡、入籍）和六张一组同一套样式：米色底、思源宋体大标题加黄色标记、一张真实截图、底部二维码卡。首页截图 `site/posters/home*.jpg` 用 `tools/homeshots.cjs` 重截（`node tools/homeshots.cjs site site/posters`）（选好考试类型后的首页，各一张）。
- 推荐人和海报：后台“推荐人”栏登记推广的人（名字、代号、佣金比例），生成 `?r=代号` 链接；每个链接可以生成带二维码的海报（`site/poster.js`，画在画布上）和单独的二维码。二维码用的是 `site/vendor/qrcode.js`（Kazuhiko Arase，MIT 许可）。
- 题库更正存在数据库里，应用启动时从 `/api/patches` 读取并盖在题库文件上；付费题的更正用 `CONTENT_KEY` 加密。下次重建题库文件时应把更正并入源文件。

### 推荐人和销售报表

- 发给朋友的链接在网址后加 `?r=名字`（英文字母、数字、短横线，最长 40 个）。名字记在访客的设备上，也留在地址栏里，付款时作为 `client_reference_id` 交给 Stripe。没有链接的人可以在解锁页“朋友推荐来的？”里手填。
- `site/sales.html` 是卖家自己看的报表：按月份和推荐人汇总单数、金额和佣金，可下载表格。它调用 `/api/sales`（`server/sales-core.mjs`），需要再设一个机密 `ADMIN_KEY`（至少 16 个字符的管理密码），并且必须设置 `PAYMENT_LINK`。报表不返回任何买家信息，不扣退款。

流程：买家付款后被带回网站，网页把这笔付款的编号交给 `/api/unlock`，函数向 Stripe 核实确已付款，
返回题库密钥和一个属于这位买家的解锁码，浏览器随即解锁。换设备时输入解锁码，或者填付款邮箱找回。
函数不保存任何数据：解锁码的前半段由付款编号算出，后半段是前半段的签名。

访问 `https://你的域名/api/unlock` 会返回 `{"ok":true,"configured":true}`，可以用来确认函数和密钥已经就位。

## 手动发放解锁码

不经过网上付款的买家（赠送、线下收款）可以直接发一个码。以下命令都需要用一个已有的有效解锁码来证明身份：

```
node tools/bank.mjs codes 50 --code XXXX-XXXX-XXXX     # 新增 50 个解锁码并打印
node tools/bank.mjs revoke <某个码> --code XXXX-XXXX-XXXX
node tools/bank.mjs check --code XXXX-XXXX-XXXX        # 检查题库能否正常打开
```

说明：题库在浏览器里解密，解锁码只能防君子，拿到码的人可以转给别人。发现某个码被传开：手动发放的码用 `revoke` 撤销，
付款后自动发放的码写进 `REVOKED`；如果要彻底换一把密钥，用 `build --new` 重新生成并更新 `CONTENT_KEY`（已购买的人需要重新解锁）。

## 修改题目

```
node tools/bank.mjs export --code XXXX-XXXX-XXXX       # 导出到 content/all.json
# 修改 content/all.json
node tools/bank.mjs build --code XXXX-XXXX-XXXX        # 重新生成 site/data/
CIVIQUE_CODE=XXXX-XXXX-XXXX node tools/test.cjs        # 跑一遍测试
```

每道题的格式：`id`、`theme`（principes / institutions / droits / histoire / societe）、`levels`（csp、cr）、
`kind`（connaissance / situation）、`q` 法语题干、`qz` 中文题干、`opts` 四个法语选项（**第一个永远是正确答案**，
显示时会打乱）、`optsz` 对应中文、`explain` 中文讲解、`vocab` 生词、`src` 对照的官方讲义。

### 考点速记和机经

除了题目，`content/` 里还可以放两个文件，`build` 时一起打包：

- `cards.json`：考点速记。每张卡片 `id`、`theme`、`title`、`lead`（一句话说明）、`points`（要点）、`terms`（生词）、`src`（对照的官方讲义）。
  每个主题的第一张免费（可用 `free_cards.json` 指定），其余在加密题库里，免费用户只看到标题。
- `recall.json`：机经，也就是考生在网上分享的考后回忆。每场考试一条：`when`（考试年月，如 `2026-10`）、`level`（csp / cr / nat，可省略）、
  `note`（一句话印象，可省略）、`items`。`items` 里每一项要么是 `{ "ref": "题目编号" }`（对应题库里的一道题），
  要么是 `{ "text": "中文描述", "kind": "situation", "theme": "droits" }`（题库里还没有的题）。
  **只记录考试时间和考了什么，不写任何账号、昵称或链接**（文件里出现 `@`、网址等内容时 `build` 会直接报错）。
  机经列表对所有人可见，题目的讲解仍然需要解锁。

免费试用题由 `content/free_ids.json` 决定（首次生成时自动挑选：每个主题每种居留卡 6 道知识题，外加每个有情景题的主题 3 道）。

## 报名页和考场名单

“报名”页写的是从报名到拿证明的流程，并可以按城市、省号、邮编或当前位置查考场。报名和交费只在两家官方考试机构的网站上进行，本站只给出链接。
`site/data/centres.json` 是 France Éducation International 官网考场地图上法国境内的考场：`asof` 是取数日期，`c` 里每一项是
`[名称, 街道, 邮编, 城市, 纬度, 经度, 电话, 网站]`（官网坐标明显有误的考场，经纬度留空，不显示距离）。考场会增减，应定期对照官网更新。
巴黎工商会的考场只能在它的网站上按城市查，没有收录。用户的位置只在浏览器里用来算距离，不上传。

## “我要不要考”自测

`#check` 页用两三个问题告诉访客要不要考、考哪一种，免费。判断规则写在 `site/app.js` 的 `CHK`（问题）和 `CHK_RES`（结论）里，
依据 service-public.gouv.fr 的 F39530、F39426、F17048 三个页面和内政部的总体说明（查阅于 2026-11-23）。
官方文字没有写死的情况（例如在法国上过学而免签融入合同的人），结论是“很可能不用考，请向省政府确认”，不给肯定答案。
官方页面更新后要重新核对这两张表，并改页面底部的查阅日期。

## 朗读录音

点“听”时播放的是提前录好的音频（`site/audio/`，每道题干、每个选项、每个词一段小 mp3），所有手机听到的都一样；
某段录音不存在或播放不了时，才退回到手机自带的语音。文件名由文字算出（`site/app.js` 和 `tools/audio_names.mjs` 里的同一组函数）。

录音用的语音把法语 “-ose” 结尾（impose、chose、propose）读成开口的 o，`tools/audio.mjs` 里的 `forPiper` 把这些词改拼成 “-ause” 再交给录音（只改给录音的文字，文件名和手机自带语音用的还是原文）。发现别的词读错，加在同一个函数里，删掉对应的 mp3 重录即可。

改了题目或生词后重新录：

```
node tools/audio.mjs --content content > clips.json            # 列出所有要录的文字
python -m venv venv && venv/bin/pip install piper-tts lameenc
venv/bin/python tools/audio_gen.py clips.json site/audio fr_FR-siwis-medium.onnx   # 已有的文件会跳过
```

语音合成用开源的 Piper，声音 `fr_FR-siwis-medium`（来自 huggingface.co/rhasspy/piper-voices），基于 SIWIS 法语语料库，许可 CC BY 4.0，
网站“说明”页有署名。

## 测试

```
CIVIQUE_CODE=XXXX-XXXX-XXXX node tools/test.cjs
```

需要 Node 18+ 和 Playwright（Chromium）。覆盖：首次进入、练习、错题本、试考、倒计时到点自动交卷、
解锁（手动输入、付款后自动解锁、邮箱找回、付款处理中、伪造的付款编号）、40 题模拟考试的题量分布、
手机/桌面/深色模式下不出现横向滚动。付款相关的测试用的是真实的函数代码，只把它对 Stripe 的请求换成了测试数据。
