/* Ключ подписи Android (PKCS12) создаётся в браузере и никуда, кроме секретов вашего репозитория, не уходит.
   RSA генерирует сам браузер (WebCrypto, быстро), сертификат и контейнер собирает node-forge. */
(function (root) {
  'use strict';

  function password(length) {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
    const bytes = new Uint8Array(length || 24);
    root.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => abc[b % abc.length]).join('');
  }

  async function create(options) {
    const forge = options.forge || root.forge;
    const subtle = options.subtle || root.crypto.subtle;
    const pass = options.password || password();
    const pair = await subtle.generateKey(
      { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
      true, ['sign', 'verify']);
    const pkcs8 = new Uint8Array(await subtle.exportKey('pkcs8', pair.privateKey));
    const key = forge.pki.privateKeyFromAsn1(forge.asn1.fromDer(forge.util.binary.raw.encode(pkcs8)));

    const cert = forge.pki.createCertificate();
    cert.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
    const serial = new Uint8Array(8);
    root.crypto.getRandomValues(serial);
    serial[0] &= 0x7f; // положительное число
    cert.serialNumber = Array.from(serial, (b) => b.toString(16).padStart(2, '0')).join('');
    cert.validity.notBefore = new Date(Date.now() - 86400000);
    cert.validity.notAfter = new Date(Date.now() + (options.years || 30) * 365.25 * 86400000);
    // Кириллица только с типом UTF8String: по умолчанию forge пишет PrintableString и портит контейнер.
    const utf8 = (v) => ({ value: v, valueTagClass: forge.asn1.Type.UTF8 });
    const attrs = [
      Object.assign({ name: 'commonName' }, utf8(options.name || 'App')),
      Object.assign({ name: 'organizationName' }, utf8(options.organization || 'BlockoApp')),
    ];
    cert.setSubject(attrs);
    cert.setIssuer(attrs);
    cert.sign(key, forge.md.sha256.create());

    const p12 = forge.pkcs12.toPkcs12Asn1(key, [cert], pass, { algorithm: '3des', friendlyName: 'app', generateLocalKeyId: true });
    const der = forge.asn1.toDer(p12).getBytes();
    const certDer = forge.asn1.toDer(forge.pki.certificateToAsn1(cert)).getBytes();
    const sha = forge.md.sha256.create();
    sha.update(certDer);
    return {
      base64: forge.util.encode64(der),
      bytes: Uint8Array.from(der, (c) => c.charCodeAt(0)),
      password: pass,
      alias: 'app',
      sha256: sha.digest().toHex().toUpperCase().match(/../g).join(':'),
    };
  }

  const api = { create, password };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Keystore = api;
})(typeof self !== 'undefined' ? self : globalThis);
