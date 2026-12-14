# 独立网站版（员工不需要 Claude 账号）

同一套租车管理页面，换成自己的后端：员工用 **邮箱 + 密码** 登录，手机浏览器打开网址就能用。

```
员工手机/电脑 ──> 网站（docs/ 里的几个静态文件，放在任何静态托管上）
                    │ 登录、读写数据、存罚单照片
                    ▼
                 Supabase（数据库 + 登录 + 照片存储 + 一个服务器函数）
                    │ 只有「识别罚单」这一步
                    ▼
                 Claude API（密钥只存在 Supabase 服务器上，网页里没有）
```

## 文件

| 文件 | 作用 |
|---|---|
| `../index.html` | 页面本身（和 Claude 里那一版是同一份） |
| `backend.js` | 登录界面 + 把页面接到 Supabase |
| `config.js` | 填 Supabase 项目地址和公开密钥（留空 = 只显示演示数据） |
| `ocr.js` + `ocr/` | 免费的本机罚单识别（开源 Tesseract 7.0.0 + 法语识别数据，在员工手机上运行，照片不外传） |
| `supabase.js` | Supabase 官方浏览器库（2.120.0，随站点一起发布，不依赖外部 CDN） |
| `supabase/schema.sql` | 建表、权限规则、照片存储 |
| `supabase/functions/read-fine/` | 服务器函数：用 Claude 读罚单照片 |
| `build.mjs` | `node standalone/build.mjs` → 生成仓库根目录的 `docs/`（整个文件夹就是网站） |

## 开通步骤（一次性）

1. **建 Supabase 项目**：supabase.com 注册 → New project，区域选欧洲（如 Paris / Frankfurt）。
2. **建表**：SQL Editor 里粘贴 `supabase/schema.sql` 全文，运行。
3. **关掉自助注册**：Authentication → Sign In / Providers → 关闭 “Allow new users to sign up”。
4. **开员工账号**：Authentication → Users → Add user（填邮箱和密码，勾选 Auto Confirm）。每个员工一个，或者全店共用一个都可以。
   然后在 SQL Editor 运行：
   `insert into public.staff (user_id) select id from auth.users on conflict do nothing;`
5. **罚单识别**：默认是免费的本机识别（`config.js` 里 `fineReader: "local"`），不需要任何设置，可以跳过这一步。
   想要更准的 Claude 识别（拍歪、拍糊也能认，每张约几分钱）时才需要：
   - 在 console.anthropic.com 建一个 API key（按用量付费，需要先充值）。
   - Supabase → Edge Functions → Secrets，新增 `ANTHROPIC_API_KEY`，把 key 粘进去。**不要把 key 发在聊天里或写进任何文件。**
   - 部署函数：`supabase functions deploy read-fine`，然后把 `config.js` 里改成 `fineReader: "claude"`。
6. **填配置**：Project Settings → API，把 Project URL 和 anon / publishable key 填进 `docs/config.js`。
7. **上线**：GitHub 仓库 Settings → Pages → Deploy from a branch → 选这个分支和 `/docs` 文件夹（或把 `docs/` 放到任何静态托管），把网址发给员工。

## 权限是怎么保证的

- 没登录的人：只能看到登录页，数据库和照片一律拒绝访问（数据库行级权限，不是靠网页隐藏）。
- 登录了但不在 `staff` 名单里：同样拒绝，并提示“请找老板开通”。
- 员工离职：在 Authentication → Users 里删掉账号即可。
- `config.js` 里的 URL 和 key 是公开信息，不是秘密；Claude API key 才是秘密，只在服务器上。

## 费用（大致）

- Supabase 免费档足够这个用量；注意免费项目 **连续一周没人用会被暂停**，要在后台点一下恢复（数据不丢）。长期用建议升级付费档。
- 罚单识别：默认本机识别，免费。换成 Claude 识别才按张计费（每张约几分钱欧元）。
- 静态托管：免费。

## 改了页面以后

改 `../index.html` 后运行 `node standalone/build.mjs`，提交并推送即可，Pages 会自动更新。已填好的 `docs/config.js` 不会被覆盖。
