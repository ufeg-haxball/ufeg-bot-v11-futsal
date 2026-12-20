module.exports = Object.freeze({
  // false yapilirsa oda, hesap ve takim sistemleri calismaya devam eder;
  // yalnizca futbol kurallarinin otomatik mudahaleleri kapanir.
  enabled: true,
  features: Object.freeze({
    offside: false,
    foul: false,
    slide: false,
    ballCurve: false,
    // Asagidaki anahtarlar simdiden ayrildi. Sistemleri eklendiginde ayni
    // merkezden yonetilecekler.
    throwIn: false,
    corner: false,
    goalKick: false,
    freeKick: false,
    penalty: false,
    referee: false,
  }),
});
