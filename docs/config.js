/* Supabase 项目地址和公开密钥。这两个值本来就是公开的；保护数据的是登录和数据库里的权限规则。 */
window.APP_CONFIG = {
  supabaseUrl: "https://anhdlwwmamsuxfnmzkvt.supabase.co",
  supabaseKey: "sb_publishable_mu4PB18uQERsYNDvjtGIzA_3KhiVg7z",
  // 罚单照片识别："local" = 免费，在员工手机上认字；"claude" = 更准，需要另外配置（按张计费）；false = 只手动填
  fineReader: "local"
};
