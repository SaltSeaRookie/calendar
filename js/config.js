/*
 * 網站設定（給作者修改）
 *
 * googleClientId：Google Cloud 的 OAuth 2.0「網頁應用程式」用戶端 ID。
 *   留空時，雲端存檔功能會顯示「尚未開放」。
 *   建立方式見 README「Google 登入設定」。
 *
 * wishEmail：許願要寄到的信箱。
 * wishEndpoint：FormSubmit 的送信網址。啟用後可以把 email 換成 FormSubmit 給的隨機代碼，
 *   避免信箱直接出現在網頁原始碼裡。
 */
window.TW_CONFIG = {
  googleClientId: '',
  wishEmail: 'kmfb2018@gmail.com',
  wishEndpoint: 'https://formsubmit.co/ajax/kmfb2018@gmail.com'
};
