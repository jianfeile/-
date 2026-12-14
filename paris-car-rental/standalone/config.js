/* 把 Supabase 项目的两个值填在这里（Project Settings → API）。
   这两个值本来就是公开的，可以放在网页里；真正保护数据的是登录和数据库里的权限规则。
   留空 = 网站只显示演示数据。 */
window.APP_CONFIG = {
  supabaseUrl: "",
  supabaseKey: "",
  // 罚单照片自动识别。false = 不花钱：上传照片后手动填车牌和日期，系统照样自动对出是谁的罚单。
  // true = 需要先部署 read-fine 函数并配置 Claude API 密钥（按张计费，每张约几分钱）。
  fineReader: false
};
