// Envía los códigos de Worldpuz desde tu Gmail.
function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents);
    var code = String(d.code), to = String(d.to);
    if (!/^\d{6}$/.test(code) || !/^[^\s@,;<>]+@[^\s@,;<>]+$/.test(to)) throw new Error('Datos no válidos');
    var info = 'Vale durante 10 minutos. No se lo des a nadie: el equipo nunca te lo pedirá. Si no lo pediste tú, ignora este correo.';
    MailApp.sendEmail({
      to: to,
      name: 'Worldpuz',
      subject: code + ' es tu código de Worldpuz',
      body: 'Tu código de Worldpuz es ' + code + '. ' + info,
      htmlBody: '<div style="background:#0b0b09;padding:32px 16px;font-family:Arial,sans-serif;color:#f5f1e3;text-align:center">' +
        '<p style="font-size:22px;font-weight:bold;color:#ffcc00">Worldpuz</p><p>Escribe este código para verificar tu cuenta:</p>' +
        '<p style="display:inline-block;padding:14px 26px;border-radius:10px;background:#ffcc00;color:#17150c;font-size:32px;font-weight:bold;letter-spacing:8px">' + code + '</p>' +
        '<p style="color:#b5b09d;font-size:13px">' + info + '</p></div>'
    });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
