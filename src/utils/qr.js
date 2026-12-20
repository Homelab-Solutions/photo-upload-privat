const QRCode = require('qrcode');

function eventUrl(baseUrl, eventId, password) {
  const url = new URL(`e/${eventId}`, `${baseUrl}/`);
  url.searchParams.set('pwd', password);
  return url.toString();
}

async function eventQrDataUrl(baseUrl, eventId, password) {
  return QRCode.toDataURL(eventUrl(baseUrl, eventId, password), { margin: 1, width: 320 });
}

module.exports = { eventUrl, eventQrDataUrl };
