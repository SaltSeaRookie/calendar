/*
 * 中華民國 116 年（西元 2027 年）政府行政機關辦公日曆表
 * 來源：行政院人事行政總處（https://www.dgpa.gov.tw/）核定公告。
 * 全年放假 121 日、無補行上班日、3 日以上連續假期 9 個。
 *
 * type:
 *   holiday       國定假日（當天放假；若落在週末，當天本來就放假）
 *   compensatory  補假（國定假日適逢週末，於前／後一個上班日補假）
 *   makeup        補行上班（2027 年沒有，保留欄位以便日後沿用）
 *   observance    紀念日（一般上班族不放假，僅標示）
 */
(function (root) {
  var DATA = {
    year: 2027,
    rocYear: 116,
    source: '行政院人事行政總處《116 年政府行政機關辦公日曆表》',
    sourceUrl: 'https://www.dgpa.gov.tw/',
    totalOffDays: 121,
    days: [
      { date: '2027-01-01', name: '開國紀念日', short: '元旦', type: 'holiday' },

      { date: '2027-02-04', name: '小年夜（除夕前一日）', short: '小年夜', type: 'holiday' },
      { date: '2027-02-05', name: '除夕', short: '除夕', type: 'holiday' },
      { date: '2027-02-06', name: '春節（初一）', short: '初一', type: 'holiday' },
      { date: '2027-02-07', name: '春節（初二）', short: '初二', type: 'holiday' },
      { date: '2027-02-08', name: '春節（初三）', short: '初三', type: 'holiday' },
      { date: '2027-02-09', name: '春節補假', short: '補假', type: 'compensatory',
        note: '初一（2/6）適逢週六，於 2/9 補假' },
      { date: '2027-02-10', name: '春節補假', short: '補假', type: 'compensatory',
        note: '初二（2/7）適逢週日，於 2/10 補假' },

      { date: '2027-02-28', name: '和平紀念日', short: '228', type: 'holiday' },
      { date: '2027-03-01', name: '和平紀念日補假', short: '補假', type: 'compensatory',
        note: '和平紀念日（2/28）適逢週日，於 3/1 補假' },

      { date: '2027-04-04', name: '兒童節', short: '兒童節', type: 'holiday' },
      { date: '2027-04-05', name: '民族掃墓節（清明節）', short: '清明', type: 'holiday' },
      { date: '2027-04-06', name: '兒童節補假', short: '補假', type: 'compensatory',
        note: '兒童節（4/4）適逢週日，且隔天 4/5 為清明節，於 4/6 補假' },

      { date: '2027-04-30', name: '勞動節補假', short: '補假', type: 'compensatory',
        note: '勞動節（5/1）適逢週六，於 4/30 補假' },
      { date: '2027-05-01', name: '勞動節', short: '勞動節', type: 'holiday' },

      { date: '2027-06-09', name: '端午節', short: '端午', type: 'holiday' },

      { date: '2027-08-01', name: '原住民族日', short: '原民日', type: 'observance',
        note: '依規定僅原住民族放假' },

      { date: '2027-09-15', name: '中秋節', short: '中秋', type: 'holiday' },
      { date: '2027-09-28', name: '孔子誕辰紀念日（教師節）', short: '教師節', type: 'holiday' },

      { date: '2027-10-10', name: '國慶日', short: '國慶', type: 'holiday' },
      { date: '2027-10-11', name: '國慶日補假', short: '補假', type: 'compensatory',
        note: '國慶日（10/10）適逢週日，於 10/11 補假' },

      { date: '2027-10-25', name: '臺灣光復暨金門古寧頭大捷紀念日', short: '光復節', type: 'holiday' },

      { date: '2027-12-24', name: '行憲紀念日補假', short: '補假', type: 'compensatory',
        note: '行憲紀念日（12/25）適逢週六，於 12/24 補假' },
      { date: '2027-12-25', name: '行憲紀念日', short: '行憲', type: 'holiday' },

      { date: '2027-12-31', name: '開國紀念日補假', short: '補假', type: 'compensatory',
        note: '2028 年開國紀念日（1/1）適逢週六，於 2027/12/31 補假' },

      // 跨年銜接用（2028 年元旦），僅用於計算 12/31 起的連假長度
      { date: '2028-01-01', name: '開國紀念日（2028）', short: '元旦', type: 'holiday', context: true }
    ]
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = DATA;
  else root.TW2027_DATA = DATA;
})(typeof self !== 'undefined' ? self : this);
