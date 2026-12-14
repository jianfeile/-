/* 把 Supabase 项目的两个值填在这里（Project Settings → API）。
   这两个值本来就是公开的，可以放在网页里；真正保护数据的是登录和数据库里的权限规则。
   留空 = 网站只显示演示数据。 */
window.APP_CONFIG = {
  supabaseUrl: "",
  supabaseKey: "",
  // 罚单照片自动识别：
  //   "local"  = 免费。在员工自己的手机上认字，照片不发给第三方。能认车牌、日期时间、金额；照片要拍正、拍清楚。
  //   "claude" = 更准，拍歪拍糊也能认。需要部署 read-fine 函数并配置 Claude API 密钥（每张约几分钱）。
  //   false    = 不识别，手动填车牌和日期。
  fineReader: "local"
};
