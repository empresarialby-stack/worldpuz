function doPost(e) {
  var r = { ok: true };
  try {
    var d = JSON.parse(e.postData.contents);
    var n = Number(d.code) + 1000000;
    var c = String(n).slice(-6);
    var to = String(d.to).split(",")[0];
    var s = c + " es tu código de WorldPuzz";
    var t = "Tu código es " + c + ".";
    t += " Vale 10 minutos.";
    t += " No se lo des a nadie.";
    var o = { name: "WorldPuzz" };
    MailApp.sendEmail(to, s, t, o);
  } catch (err) {
    r = { ok: false, error: String(err) };
  }
  var j = JSON.stringify(r);
  return ContentService.createTextOutput(j);
}
