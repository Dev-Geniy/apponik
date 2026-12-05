/* Окно приветствия при каждом входе: что умеет Apponik, донат по желанию, установка. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const CONFIG = window.APPONIK_CONFIG || {};
  let installPrompt = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if ($('welcome').open) render(); });

  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'html') el.innerHTML = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
    return el;
  }

  function qr(text) {
    const code = window.qrcode(0, 'M');
    code.addData(text);
    code.make();
    return h('img', { alt: 'QR-код кошелька', src: code.createDataURL(4, 8) });
  }

  function copy(text) {
    return navigator.clipboard.writeText(text).then(() => true, () => false);
  }

  function wallets() {
    const list = (CONFIG.wallets || []).filter((w) => w && w.address);
    if (!list.length) return h('p', { class: 'muted' }, 'Кошелёк для донатов скоро появится.');
    return h('div', { class: 'downloads' }, list.map((w) => h('div', { class: 'wallet' },
      qr(w.address),
      h('div', {},
        h('b', {}, [w.label, w.network].filter(Boolean).join(' · ')),
        h('code', {}, w.address),
        h('button', { class: 'chip', type: 'button', onclick: (e) => copy(w.address).then((ok) => { if (ok) e.target.textContent = 'Скопировано'; }) }, 'Копировать адрес'),
      ),
    )));
  }

  function install() {
    if (window.apponikDesktop) return null;
    const parts = [];
    if (installPrompt) parts.push(h('button', { class: 'chip', type: 'button', onclick: async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); } }, 'Установить как приложение'));
    parts.push(h('a', { class: 'chip', href: 'https://github.com/Dev-Geniy/apponik/releases/latest', target: '_blank', rel: 'noopener' }, 'Программа для ПК (релизы)'));
    return h('div', { class: 'row' }, parts);
  }

  function render() {
    const body = $('welcomeBody');
    body.textContent = '';
    $('welcomeHero').textContent = '';
    $('welcomeHero').append(
      h('div', { class: 'w-hero' },
        h('div', { class: 'logo', html: document.querySelector('header .logo').innerHTML }),
        h('span', { class: 'w-free' }, '100% бесплатно'),
        h('h2', {}, 'Сайт в приложение за 10 минут'),
        h('p', {}, 'Android, Windows, Linux, macOS и iPhone из одной ссылки. Без подписок и водяных знаков: файлы, ключ подписи и исходники остаются у вас.'),
      ));
    body.append(...[
      h('ul', { class: 'perks' },
        h('li', {}, h('b', {}, 'Всё заполнится само'), 'Вставьте ссылку: название, цвет и иконка подтянутся с сайта'),
        h('li', {}, h('b', {}, 'Сборка в вашем GitHub'), 'Бесплатно, без очередей, файлы появятся в Releases'),
        h('li', {}, h('b', {}, 'Лёгкие приложения'), 'APK около 120 КБ, установщик для ПК около 3 МБ'),
        h('li', {}, h('b', {}, 'Без токена тоже можно'), 'Архив проекта или веб-приложение для iPhone'),
      ),
      h('p', { class: 'small muted' }, 'Apponik работает бесплатно и без ограничений. Если он сэкономил вам деньги, поддержите развитие донатом, по желанию:'),
      wallets(),
      install(),
      h('p', { class: 'dev' },
        h('a', { class: 'dev-link', href: 'https://chernov.men/', target: '_blank', rel: 'noopener author', title: 'Сайт разработчика: chernov.men' },
          h('span', {}, 'Разработчик'), h('img', { src: 'icons/chernov.png', alt: '', width: 22, height: 22 }), h('b', {}, 'Chernov Agency')),
        h('span', { class: 'muted' }, ' · версия ' + self.APPONIK_VERSION)),
    ].filter(Boolean));
  }

  function open() {
    render();
    if (!$('welcome').open) $('welcome').showModal();
    $('welcome').querySelector('.foot .primary').focus();
    $('welcomeBody').scrollTop = 0;
  }

  window.Welcome = {
    open,
    start(afterClose) {
      $('welcomeTour').onclick = () => { $('welcome').close(); setTimeout(() => window.Tour.start(), 150); };
      if (afterClose) $('welcome').addEventListener('close', afterClose, { once: true });
      open();
    },
  };
})();
